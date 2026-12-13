"use client";

import {
  conexionInicial,
  etiquetaResolucion,
  reducirConexion,
  textoConexion,
  TEXTO_RECHAZO,
  type EstadoConexion,
  type EventoConexion,
  type MensajeCelular,
  type MotivoRechazo,
} from "@/core/dominio/camara";
import { EnlaceAnfitrion, type AbrirSenal, type Cuentas } from "./enlace";
import { servidoresIce } from "./ice";
import { senalSupabase } from "./senal";

/**
 * Lado PC de la cámara del celular: genera el token del QR privado, empareja un solo
 * celular y recibe su video por WebRTC (el celular ofrece, la PC responde).
 * Entrega un `MediaStream` cuando hay video y avisa cuando se cae: la decisión de qué
 * cámara se usa la toma `FuenteCamara`.
 */

export type FaseAnfitrion = "apagada" | "generando" | "esperando" | "vencido" | "por-confirmar" | "conectando" | "activa" | "reintentando" | "caida" | "error";

export type VistaAnfitrion = {
  fase: FaseAnfitrion;
  /** Estado en una línea, para mostrar tal cual. */
  texto: string;
  /** Token del QR privado. Null apenas un celular lo toma: no se vuelve a dibujar. */
  token: string | null;
  venceMs: number | null;
  dispositivo: string | null;
  resolucion: string | null;
  frente: "user" | "environment" | null;
  /** El celular tiene micrófono abierto (se puede usar como micrófono de la charla). */
  celularConMicrofono: boolean;
  silenciado: boolean;
  /** Último intento rechazado o desconexión, para avisarle al speaker. */
  aviso: string | null;
};

export type MotivoStream = "activa" | "caida" | "desconectado";

type Opciones = {
  abrir?: AbrirSenal;
  cuentas?: Cuentas;
  /** En vivo el speaker confirma al celular antes de que entre su video. */
  pideConfirmar: () => boolean;
  quiereAudio: () => boolean;
  al: {
    vista: (v: VistaAnfitrion) => void;
    /** Hay video del celular (stream) o dejó de haberlo (null). */
    stream: (s: MediaStream | null, motivo: MotivoStream) => void;
    log?: (texto: string, tipo?: "info" | "error") => void;
  };
};

const VISTA_APAGADA: VistaAnfitrion = {
  fase: "apagada",
  texto: "",
  token: null,
  venceMs: null,
  dispositivo: null,
  resolucion: null,
  frente: null,
  celularConMicrofono: false,
  silenciado: false,
  aviso: null,
};

export class AnfitrionCamara {
  private enlace: EnlaceAnfitrion | null = null;
  private pc: RTCPeerConnection | null = null;
  private sesion = -1;
  private remoto: MediaStream | null = null;
  private candidatos: RTCIceCandidateInit[] = [];
  private conexion: EstadoConexion = conexionInicial(0);
  private aceptado = false;
  private entregado = false;
  private pulso: ReturnType<typeof setInterval> | null = null;
  private trabajo: Promise<void> = Promise.resolve();
  private turno = 0;
  private v: VistaAnfitrion = VISTA_APAGADA;

  constructor(private o: Opciones) {}

  vista(): VistaAnfitrion {
    return this.v;
  }

  private publicar(cambio: Partial<VistaAnfitrion>) {
    this.v = { ...this.v, ...cambio };
    this.o.al.vista(this.v);
  }

  /** Genera un QR nuevo (el anterior deja de servir). */
  async generar() {
    this.soltar();
    const turno = ++this.turno;
    this.v = { ...VISTA_APAGADA, fase: "generando", texto: "Preparando el QR" };
    this.o.al.vista(this.v);
    try {
      const enlace = await EnlaceAnfitrion.crear({
        abrir: this.o.abrir ?? senalSupabase,
        cuentas: this.o.cuentas,
        pideConfirmar: this.o.pideConfirmar,
        quiereAudio: this.o.quiereAudio,
        al: {
          emparejamiento: (e) => {
            if (turno !== this.turno) return;
            if (e.fase === "vencido") this.publicar({ fase: "vencido", texto: "El QR venció", token: null });
            // Tomado: el QR ya no sirve para nadie más, se deja de mostrar.
            if (e.fase === "tomado" && !e.aceptado && this.v.fase === "esperando") this.publicar({ fase: "conectando", texto: "Celular encontrado", token: null });
          },
          porConfirmar: (dispositivo) => turno === this.turno && this.publicar({ fase: "por-confirmar", texto: "Un celular quiere conectarse", dispositivo, token: null }),
          aceptado: (dispositivo) => turno === this.turno && this.alAceptar(dispositivo),
          intento: (motivo) => turno === this.turno && this.alIntento(motivo),
          mensaje: (m) => turno === this.turno && this.alMensaje(m),
          senal: (e) => {
            if (turno !== this.turno) return;
            if (e === "caida" && (this.v.fase === "esperando" || this.v.fase === "generando")) this.publicar({ aviso: "Sin conexión con el servicio de emparejamiento. Revisá internet." });
            else if (e === "conectada" && this.v.fase === "esperando") this.publicar({ aviso: null });
          },
        },
      });
      if (turno !== this.turno) return enlace.cerrar();
      this.enlace = enlace;
      this.conexion = conexionInicial(performance.now());
      this.pulso = setInterval(() => this.tic(), 1000);
      this.publicar({ fase: "esperando", texto: textoConexion("emparejando", "pc"), token: enlace.token, venceMs: enlace.venceMs });
    } catch (e) {
      if (turno !== this.turno) return;
      this.publicar({ fase: "error", texto: "No pude preparar el QR", aviso: (e as Error).message });
    }
  }

  /** El speaker acepta o rechaza al celular que espera (en vivo). */
  confirmar(acepta: boolean) {
    this.enlace?.confirmar(acepta);
    if (!acepta) this.desconectar("Rechazaste ese celular.");
  }

  /** Pedirle (o no) el audio al celular para usarlo como micrófono. */
  usarAudio(activo: boolean) {
    this.enlace?.enviar({ tipo: "audio", activo });
  }

  /** Corta todo y avisa al celular. Para volver hace falta un QR nuevo. */
  desconectar(aviso: string | null = null) {
    const habia = this.entregado;
    this.soltar();
    this.v = { ...VISTA_APAGADA, aviso };
    this.o.al.vista(this.v);
    if (habia) this.o.al.stream(null, "desconectado");
  }

  private soltar() {
    this.turno++;
    if (this.pulso) clearInterval(this.pulso);
    this.pulso = null;
    this.enlace?.cerrar();
    this.enlace = null;
    this.cerrarPc();
    this.aceptado = false;
    this.entregado = false;
  }

  private cerrarPc() {
    const pc = this.pc;
    this.pc = null;
    this.remoto = null;
    this.candidatos = [];
    if (!pc) return;
    pc.ontrack = pc.onicecandidate = pc.oniceconnectionstatechange = null;
    pc.close();
  }

  private alIntento(motivo: MotivoRechazo) {
    const texto = motivo === "usado" ? "Otro dispositivo intentó usar este QR y se lo rechazó." : motivo === "otra-cuenta" ? "Ese celular tiene otra cuenta: no se conectó." : null;
    if (texto) {
      this.o.al.log?.(`Cámara del celular: ${texto}`, "error");
      this.publicar({ aviso: texto });
    }
    if (motivo === "otra-cuenta") this.desconectar(`${TEXTO_RECHAZO["otra-cuenta"].titulo}. ${TEXTO_RECHAZO["otra-cuenta"].cuerpo}`);
  }

  private alAceptar(dispositivo: string) {
    this.aceptado = true;
    this.despachar({ tipo: "emparejado", ahora: performance.now() });
    this.publicar({ dispositivo, token: null, aviso: null });
    this.o.al.log?.(`Cámara del celular: emparejado con ${dispositivo}.`);
  }

  private alMensaje(m: MensajeCelular) {
    switch (m.tipo) {
      case "oferta":
        return this.encolar(() => this.responder(m.sesion, m.gen, m.sdp));
      case "candidato":
        return this.encolar(async () => {
          if (m.sesion !== this.sesion || !m.candidato) return;
          if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.candidato as RTCIceCandidateInit).catch(() => {});
          else this.candidatos.push(m.candidato as RTCIceCandidateInit);
        });
      case "estado":
        return this.publicar({ frente: m.frente, silenciado: m.silenciado, celularConMicrofono: m.conMicrofono });
      case "chau":
        this.o.al.log?.("Cámara del celular: el celular se desconectó.");
        return this.desconectar("El celular se desconectó.");
    }
  }

  private encolar(paso: () => Promise<void>) {
    const turno = this.turno;
    this.trabajo = this.trabajo
      .then(() => (turno === this.turno ? paso() : undefined))
      .catch((e) => this.o.al.log?.(`Cámara del celular: ${(e as Error).message}`, "error"));
  }

  private async responder(sesion: number, gen: number, sdp: string) {
    const turno = this.turno;
    if (sesion < this.sesion) return;
    if (sesion !== this.sesion || !this.pc) {
      // El celular armó una conexión nueva: la anterior no sirve más.
      this.cerrarPc();
      this.sesion = sesion;
      const iceServers = await servidoresIce();
      if (turno !== this.turno || sesion !== this.sesion) return;
      const pc = new RTCPeerConnection({ iceServers });
      this.pc = pc;
      pc.ontrack = (e) => {
        if (pc !== this.pc) return;
        this.remoto ??= e.streams[0] ?? new MediaStream();
        if (!this.remoto.getTracks().includes(e.track)) this.remoto.addTrack(e.track);
        this.entregar();
      };
      pc.onicecandidate = (e) => pc === this.pc && this.enlace?.enviar({ tipo: "candidato", sesion, candidato: (e.candidate?.toJSON() as Record<string, unknown> | undefined) ?? null });
      pc.oniceconnectionstatechange = () => pc === this.pc && this.despachar({ tipo: "ice", estado: pc.iceConnectionState, ahora: performance.now() });
    }
    const pc = this.pc;
    await pc.setRemoteDescription({ type: "offer", sdp });
    for (const c of this.candidatos.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    await pc.setLocalDescription(await pc.createAnswer());
    if (pc !== this.pc || !pc.localDescription) return;
    this.enlace?.enviar({ tipo: "respuesta", sesion, gen, sdp: pc.localDescription.sdp });
  }

  private despachar(ev: EventoConexion) {
    if (!this.aceptado) return;
    const antes = this.conexion.fase;
    const { estado, efectos } = reducirConexion(this.conexion, ev);
    this.conexion = estado;
    for (const efecto of efectos) {
      if (efecto === "caida") {
        this.o.al.log?.("Cámara del celular: se cortó. Vuelvo a la cámara de la PC.", "error");
        if (this.entregado) {
          this.entregado = false;
          this.o.al.stream(null, "caida");
        }
      } else if (efecto === "reiniciar-ice" || efecto === "rehacer") {
        // Reconecta el que ofrece: se le pide al celular (si todavía escucha).
        this.enlace?.enviar({ tipo: "reiniciar" });
      }
    }
    if (estado.fase !== antes || ev.tipo === "tic") this.pintar();
    if (estado.fase === "activa") this.entregar();
  }

  /** Hay video y la conexión está activa: se lo entrega a la fuente (una vez por tramo). */
  private entregar() {
    if (this.entregado || this.conexion.fase !== "activa" || !this.remoto?.getVideoTracks().length) return;
    this.entregado = true;
    this.pintar();
    this.o.al.stream(this.remoto, "activa");
  }

  private pintar() {
    if (!this.aceptado) return;
    const fase = this.conexion.fase;
    if (fase === "emparejando" || fase === "cerrada") return;
    const ajustes = this.remoto?.getVideoTracks()[0]?.getSettings();
    const resolucion = fase === "activa" && ajustes?.width && ajustes.height ? etiquetaResolucion(ajustes.width, ajustes.height) : null;
    const texto = textoConexion(fase, "pc", resolucion);
    if (fase !== this.v.fase || texto !== this.v.texto) this.publicar({ fase, texto, resolucion });
  }

  private tic() {
    this.despachar({ tipo: "tic", ahora: performance.now() });
  }
}
