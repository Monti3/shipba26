"use client";

import {
  conexionInicial,
  etiquetaResolucion,
  reducirConexion,
  revisarToken,
  textoConexion,
  type EstadoConexion,
  type EventoConexion,
  type MensajePc,
  type MotivoRechazo,
} from "@/core/dominio/camara";
import { exportarPar, importarPar, nuevoParDeClaves } from "./cripto";
import { EnlaceCelular, type AbrirSenal, type Cuentas } from "./enlace";
import { servidoresIce } from "./ice";
import { senalSupabase } from "./senal";

/**
 * Lado celular: abre la cámara, se empareja con la PC que mostró el QR y le manda el video
 * por WebRTC (este lado ofrece). Cambiar de cámara reemplaza la pista sin renegociar; si la
 * conexión se corta, reinicia ICE y, si no alcanza, la arma de nuevo.
 */

export type FaseCelular = "inicio" | "permiso" | "sin-camara" | "emparejando" | "esperando-pc" | "conectando" | "activa" | "reintentando" | "caida" | "rechazo" | "cerrada";
export type Frente = "user" | "environment";

export type VistaCelular = {
  fase: FaseCelular;
  texto: string;
  motivo: MotivoRechazo | null;
  frente: Frente;
  girando: boolean;
  /** null: este teléfono (o esta cámara) no tiene linterna manejable. */
  linterna: boolean | null;
  conMicrofono: boolean;
  silenciado: boolean;
  /** La PC eligió usar el micrófono del celular. Si no, el audio no sale del teléfono. */
  pcUsaAudio: boolean;
  resolucion: string | null;
  detalle: string | null;
};

type Opciones = {
  token: string;
  abrir?: AbrirSenal;
  cuentas?: Cuentas;
  al: { vista: (v: VistaCelular) => void; stream: (s: MediaStream | null) => void };
};

/** 720p a 30 cuadros: buena imagen sin castigar la batería ni el wifi del lugar. */
const CUADRO = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
/** Techo del video. De ahí para abajo el control de congestión de WebRTC ajusta solo. */
const BITRATE_MAX = 2_500_000;

export function nombreDispositivo(): string {
  const ua = navigator.userAgent;
  const android = /Android [^;)]*; ([^;)]+?)(?: Build|\))/.exec(ua)?.[1]?.trim();
  if (android && android !== "K") return android.slice(0, 60);
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Celular Android";
  return "Otro dispositivo";
}

export class CelularCamara {
  private enlace: EnlaceCelular | null = null;
  private pc: RTCPeerConnection | null = null;
  private envioVideo: RTCRtpSender | null = null;
  private envioAudio: RTCRtpSender | null = null;
  private local: MediaStream | null = null;
  private audio: MediaStreamTrack | null = null;
  private sesion = 0;
  private gen = 0;
  private candidatos: RTCIceCandidateInit[] = [];
  private conexion: EstadoConexion = conexionInicial(0);
  private aceptado = false;
  private pulso: ReturnType<typeof setInterval> | null = null;
  private trabajo: Promise<void> = Promise.resolve();
  private bloqueo: WakeLockSentinel | null = null;
  private fin = false;
  private v: VistaCelular;

  constructor(private o: Opciones) {
    const revision = revisarToken(o.token, Date.now());
    const recarga = this.hayParGuardado();
    this.v = {
      fase: revision.ok || (revision.motivo === "vencido" && recarga) ? "inicio" : "rechazo",
      texto: "",
      motivo: revision.ok || recarga ? null : revision.motivo,
      frente: "environment",
      girando: false,
      linterna: null,
      conMicrofono: false,
      silenciado: false,
      pcUsaAudio: false,
      resolucion: null,
      detalle: null,
    };
  }

  vista(): VistaCelular {
    return this.v;
  }

  private publicar(cambio: Partial<VistaCelular>) {
    this.v = { ...this.v, ...cambio };
    this.o.al.vista(this.v);
  }

  /* ---------------- par de claves: sobrevive a una recarga de la pestaña ---------------- */

  private get llave() {
    return `lg-camara:${this.o.token}`;
  }

  private hayParGuardado() {
    try {
      return Boolean(sessionStorage.getItem(this.llave));
    } catch {
      return false;
    }
  }

  private async par() {
    try {
      const guardado = sessionStorage.getItem(this.llave);
      const previo = guardado ? await importarPar(guardado) : null;
      if (previo) return { par: previo, previo: true };
      const par = await nuevoParDeClaves();
      sessionStorage.setItem(this.llave, await exportarPar(par));
      return { par, previo: false };
    } catch {
      return { par: await nuevoParDeClaves(), previo: false };
    }
  }

  private olvidarPar() {
    try {
      sessionStorage.removeItem(this.llave);
    } catch {}
  }

  /* ---------------- arranque ---------------- */

  /** Con un toque del usuario: pide cámara (y micrófono, si lo dan) y busca a la PC. */
  async conectar(frente: Frente = this.v.frente) {
    if (this.fin || (this.v.fase !== "inicio" && this.v.fase !== "sin-camara")) return;
    this.publicar({ fase: "permiso", texto: "Aceptá el permiso de la cámara", motivo: null, detalle: null });
    try {
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: frente }, ...CUADRO }, audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        // Sin micrófono (o sin permiso para él) igual sirve como cámara.
        if ((e as DOMException).name === "NotAllowedError" && !(await this.camaraPermitida())) throw e;
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: frente }, ...CUADRO } });
      }
      if (this.fin) return s.getTracks().forEach((t) => t.stop());
      this.audio = s.getAudioTracks()[0] ?? null;
      this.ponerLocal(new MediaStream(s.getVideoTracks()), frente);
    } catch (e) {
      const err = e as DOMException;
      const bloqueada = err.name === "NotAllowedError" || err.name === "SecurityError";
      return this.publicar({
        fase: "sin-camara",
        texto: bloqueada ? "La cámara está bloqueada" : "No pude abrir la cámara",
        detalle: bloqueada ? "Tocá el candado junto a la dirección, permití la cámara y reintentá." : "Cerrá otras apps que la estén usando y reintentá.",
      });
    }
    void this.despertar();
    document.addEventListener("visibilitychange", this.alVolver);
    this.publicar({ fase: "emparejando", texto: textoConexion("emparejando", "celular"), conMicrofono: Boolean(this.audio) });

    const { par, previo } = await this.par();
    this.conexion = conexionInicial(performance.now());
    this.enlace = await EnlaceCelular.crear({
      token: this.o.token,
      abrir: this.o.abrir ?? senalSupabase,
      par,
      reconexion: previo,
      dispositivo: nombreDispositivo(),
      cuentas: this.o.cuentas,
      al: {
        emparejado: () => this.publicar({ fase: "conectando", texto: textoConexion("conectando", "celular") }),
        espera: () => this.publicar({ fase: "esperando-pc", texto: "Aceptá este celular desde la PC" }),
        aceptado: ({ audio }) => this.alAceptar(audio),
        rechazo: (motivo) => this.alRechazo(motivo),
        mensaje: (m) => this.alMensaje(m),
        senal: (e) => e === "caida" && this.v.fase === "emparejando" && this.publicar({ detalle: "Sin conexión. Revisá el wifi o los datos del celular." }),
      },
    });
    this.pulso = setInterval(() => this.tic(), 1000);
  }

  private async camaraPermitida() {
    try {
      return (await navigator.permissions.query({ name: "camera" as PermissionName })).state !== "denied";
    } catch {
      return true;
    }
  }

  private ponerLocal(s: MediaStream, frente: Frente) {
    this.local = s;
    const pista = s.getVideoTracks()[0] as MediaStreamTrack | undefined;
    if (pista) pista.contentHint = "motion";
    const real = pista?.getSettings().facingMode as Frente | undefined;
    const conLinterna = Boolean((pista?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch);
    this.publicar({ frente: real === "user" || real === "environment" ? real : frente, linterna: conLinterna ? false : null });
    this.o.al.stream(s);
  }

  /* ---------------- emparejamiento ---------------- */

  private alAceptar(audio: boolean) {
    const primera = !this.aceptado;
    this.aceptado = true;
    this.publicar({ pcUsaAudio: audio });
    if (primera) {
      this.despachar({ tipo: "emparejado", ahora: performance.now() });
      this.encolar(() => this.armar());
    } else {
      // La señalización volvió después de un corte: si el video no está pasando, se retoma.
      void this.envioAudio?.replaceTrack(audio ? this.audio : null);
      if (this.conexion.fase !== "activa") this.despachar({ tipo: "reintentar", ahora: performance.now() });
    }
    this.avisarEstado();
  }

  private alRechazo(motivo: MotivoRechazo) {
    // «No encuentro la PC» después de haber estado conectado no es un rechazo: se sigue reintentando.
    if (motivo === "sin-estudio" && this.aceptado) return;
    if (motivo !== "sin-estudio") this.olvidarPar();
    this.detener();
    this.publicar({ fase: "rechazo", motivo, texto: "" });
  }

  private alMensaje(m: MensajePc) {
    switch (m.tipo) {
      case "respuesta":
        return this.encolar(async () => {
          const pc = this.pc;
          if (!pc || m.sesion !== this.sesion || m.gen !== this.gen || pc.signalingState !== "have-local-offer") return;
          await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
          for (const c of this.candidatos.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        });
      case "candidato":
        return this.encolar(async () => {
          if (m.sesion !== this.sesion || !m.candidato) return;
          if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.candidato as RTCIceCandidateInit).catch(() => {});
          else this.candidatos.push(m.candidato as RTCIceCandidateInit);
        });
      case "audio":
        this.publicar({ pcUsaAudio: m.activo });
        void this.envioAudio?.replaceTrack(m.activo ? this.audio : null);
        return;
      case "reiniciar":
        if (this.conexion.fase === "activa") this.despachar({ tipo: "reintentar", ahora: performance.now() });
        return;
      case "chau":
        this.olvidarPar();
        this.detener();
        return this.publicar({ fase: "rechazo", motivo: "cerrado", texto: "" });
    }
  }

  /* ---------------- WebRTC ---------------- */

  private encolar(paso: () => Promise<void>) {
    this.trabajo = this.trabajo.then(() => (this.fin ? undefined : paso())).catch(() => {
      // Una negociación que falla se resuelve armando la conexión de nuevo en el próximo intento.
    });
  }

  /** Conexión nueva de punta a punta. */
  private async armar() {
    const video = this.local?.getVideoTracks()[0];
    if (!video || !this.local) return;
    this.cerrarPc();
    const sesion = ++this.sesion;
    const iceServers = await servidoresIce();
    if (this.fin || sesion !== this.sesion) return;
    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    const medio = new MediaStream();
    this.envioVideo = pc.addTransceiver(video, { direction: "sendonly", streams: [medio], sendEncodings: [{ maxBitrate: BITRATE_MAX, maxFramerate: 30 }] }).sender;
    // El audio siempre tiene su carril: prenderlo o apagarlo no obliga a renegociar.
    this.envioAudio = pc.addTransceiver("audio", { direction: "sendonly", streams: [medio] }).sender;
    await this.envioAudio.replaceTrack(this.v.pcUsaAudio ? this.audio : null);
    try {
      // Si la red no da, baja resolución y cuadros de forma pareja en vez de congelarse.
      const p = this.envioVideo.getParameters();
      p.degradationPreference = "balanced";
      await this.envioVideo.setParameters(p);
    } catch {}
    pc.onicecandidate = (e) => pc === this.pc && this.enlace?.enviar({ tipo: "candidato", sesion, candidato: (e.candidate?.toJSON() as Record<string, unknown> | undefined) ?? null });
    pc.oniceconnectionstatechange = () => pc === this.pc && this.despachar({ tipo: "ice", estado: pc.iceConnectionState, ahora: performance.now() });
    await this.ofrecer(false);
  }

  private async ofrecer(reiniciarIce: boolean) {
    const pc = this.pc;
    if (!pc || pc.signalingState === "closed") return this.armar();
    if (pc.signalingState === "have-local-offer") await pc.setLocalDescription({ type: "rollback" });
    const gen = ++this.gen;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart: reiniciarIce }));
    if (pc !== this.pc || !pc.localDescription) return;
    this.enlace?.enviar({ tipo: "oferta", sesion: this.sesion, gen, sdp: pc.localDescription.sdp });
  }

  private cerrarPc() {
    const pc = this.pc;
    this.pc = this.envioVideo = this.envioAudio = null;
    this.candidatos = [];
    if (!pc) return;
    pc.onicecandidate = pc.oniceconnectionstatechange = null;
    pc.close();
  }

  private despachar(ev: EventoConexion) {
    if (this.fin) return;
    const antes = this.conexion.fase;
    const { estado, efectos } = reducirConexion(this.conexion, ev);
    this.conexion = estado;
    for (const efecto of efectos) {
      if (efecto === "reiniciar-ice") this.encolar(() => this.ofrecer(true));
      else if (efecto === "rehacer") this.encolar(() => this.armar());
    }
    if (estado.fase !== antes || ev.tipo === "tic") this.pintar();
  }

  private pintar() {
    const fase = this.conexion.fase;
    if (!this.aceptado || fase === "emparejando" || fase === "cerrada") return;
    const ajustes = this.local?.getVideoTracks()[0]?.getSettings();
    const resolucion = ajustes?.width && ajustes.height ? etiquetaResolucion(ajustes.width, ajustes.height) : null;
    const texto = textoConexion(fase, "celular", fase === "activa" ? resolucion : null);
    if (fase !== this.v.fase || texto !== this.v.texto) this.publicar({ fase, texto, resolucion });
  }

  private tic() {
    if (this.aceptado) this.despachar({ tipo: "tic", ahora: performance.now() });
  }

  /* ---------------- controles ---------------- */

  private avisarEstado() {
    this.enlace?.enviar({ tipo: "estado", frente: this.v.frente, silenciado: this.v.silenciado, conMicrofono: Boolean(this.audio) });
  }

  /** Frontal ↔ trasera, sin cortar la transmisión. */
  async girar() {
    const actual = this.local?.getVideoTracks()[0];
    if (!actual || this.v.girando || this.fin) return;
    const otro: Frente = this.v.frente === "user" ? "environment" : "user";
    this.publicar({ girando: true });
    // Un celular no abre dos cámaras a la vez: primero se suelta la que está.
    actual.stop();
    const abrir = (lado: Frente) => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: lado }, ...CUADRO } });
    try {
      let lado = otro;
      let s: MediaStream;
      try {
        s = await abrir(otro);
      } catch {
        lado = this.v.frente;
        s = await abrir(lado);
      }
      if (this.fin) return s.getTracks().forEach((t) => t.stop());
      await this.envioVideo?.replaceTrack(s.getVideoTracks()[0]);
      this.ponerLocal(s, lado);
      this.avisarEstado();
    } catch {
      this.publicar({ detalle: "Me quedé sin cámara. Cerrá otras apps que la usen." });
    } finally {
      this.publicar({ girando: false });
    }
  }

  async alternarLinterna() {
    const pista = this.local?.getVideoTracks()[0];
    if (!pista || this.v.linterna === null) return;
    const prender = !this.v.linterna;
    try {
      await pista.applyConstraints({ advanced: [{ torch: prender } as MediaTrackConstraintSet] });
      this.publicar({ linterna: prender });
    } catch {
      this.publicar({ linterna: null });
    }
  }

  alternarSilencio() {
    if (!this.audio) return;
    const silenciado = !this.v.silenciado;
    this.audio.enabled = !silenciado;
    this.publicar({ silenciado });
    this.avisarEstado();
  }

  /** Corta y avisa a la PC, que vuelve a su cámara. */
  desconectar() {
    if (this.fin) return;
    this.olvidarPar();
    this.detener(true);
    this.publicar({ fase: "cerrada", texto: textoConexion("cerrada", "celular") });
  }

  /** Al desmontar la página: suelta todo sin avisar (si fue una recarga, la PC lo espera). */
  destruir() {
    this.detener();
  }

  private detener(avisar = false) {
    if (this.fin) return;
    this.fin = true;
    if (this.pulso) clearInterval(this.pulso);
    document.removeEventListener("visibilitychange", this.alVolver);
    this.enlace?.cerrar(avisar);
    this.enlace = null;
    this.cerrarPc();
    this.local?.getTracks().forEach((t) => t.stop());
    this.audio?.stop();
    this.local = this.audio = null;
    void this.bloqueo?.release().catch(() => {});
    this.bloqueo = null;
    this.o.al.stream(null);
  }

  /* ---------------- pantalla encendida ---------------- */

  private async despertar() {
    try {
      // El bloqueo se pierde al salir de la pestaña: se vuelve a pedir al volver.
      this.bloqueo = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {}
  }

  private alVolver = () => {
    if (document.visibilityState !== "visible" || this.fin) return;
    void this.despertar();
    if (this.aceptado && this.conexion.fase !== "activa") this.despachar({ tipo: "reintentar", ahora: performance.now() });
  };
}
