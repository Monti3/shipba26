import { crearStore, type Store } from "@/core/store";
import {
  ensayoInicial,
  fuenteOcupada,
  reducirEnsayo,
  registroDe,
  type EfectoEnsayo,
  type EstadoEnsayo,
  type EventoEnsayo,
  type FuenteEnsayo,
} from "@/core/dominio/ensayo";
import {
  contadoresVacios,
  exportarDiagnostico,
  resumirCorrida,
  type ContadoresEnsayo,
  type MedicionLectura,
  type ResumenCorrida,
} from "@/core/dominio/diagnostico";
import { BRIEF_POR_DEFECTO, BriefSchema, type Brief } from "../brief";
import type { Modo } from "../director";
import { escuchar } from "../microfono";
import { Reproductor } from "../reproductor";
import type { Segmento } from "../segmento";
import { pedirTranscripcion, type Motor } from "../transcribir";
import { Subtitulador } from "../vivo";
import { escucharPestana, leerMensajeReproductor, mmssDe, ordenReproductor, ORIGEN_YOUTUBE, type RangoYoutube } from "../youtube";
import { Canal, type ModoCanal } from "./canal";

/**
 * Ensayo del Motor V2: UNA fuente, UN reloj, UN director y UNA revisión por sesión.
 *
 *   YouTube (audio de pestaña) | micrófono | archivo | replay LG-26
 *     → adaptador activo → parciales y finales identificados (epoch, seq)
 *     → Canal: Director.recibir → /api/decidir → lectura + intención visual → stores → escenario
 *
 * Nada de esto anuncia una sala, sube archivos, graba la cámara ni corta reels.
 */

export type Reconocer = "navegador" | "servidor";
export type EstadoReproductor = {
  listo: boolean;
  estado: "sin-empezar" | "fin" | "reproduciendo" | "pausa" | "cargando" | "preparado" | null;
  s: number;
  error: string | null;
  embedDenegado: boolean;
  autoplayBloqueado: boolean;
};
export type ProveedoresLab = Record<"gpt" | "claude", { disponible: boolean; director: string; artista?: string }> & {
  voz?: { servidor: boolean };
};
export type Comparacion = {
  estado: "inactiva" | "corriendo" | "lista" | "cancelada";
  corrida: "A" | "B" | null;
  resumenes: ResumenCorrida[];
  segmentos: number;
  proveedor: Modo;
  velocidad: number;
};
export type LogLab = { t: number; texto: string; tipo: "info" | "error" };

export type EstadoLab = {
  canal: Canal;
  rango: RangoYoutube | null;
  reproductor: EstadoReproductor;
  reconocer: Reconocer;
  /** Aviso sobre la fuente de audio del reconocimiento (pista no soportada, otra fuente…). */
  avisoPista: string | null;
  proveedores: ProveedoresLab | null;
  proveedor: Modo;
  brief: Brief;
  velocidad: number;
  replay: { nombre: string; segmentos: number; duracionMs: number; url: string | null } | null;
  tMs: number;
  mediciones: MedicionLectura[];
  comparacion: Comparacion;
  logs: LogLab[];
  /** El escenario cayó a 2D (sin GPU o contexto perdido). */
  degradado: boolean;
};

const REPRODUCTOR_VACIO: EstadoReproductor = {
  listo: false,
  estado: null,
  s: 0,
  error: null,
  embedDenegado: false,
  autoplayBloqueado: false,
};
const ESPERA_FINAL_MS = 1500;
const ESPERA_DIRECTOR_MS = 6000;
const UMBRAL_VOZ = 0.012;

const nuevaSesion = () => `ensayo-${Date.now().toString(36)}`;

export class Ensayo {
  readonly sesion: Store<EstadoEnsayo, EventoEnsayo, EfectoEnsayo>;
  readonly lab: Store<EstadoLab, { tipo: "fijar"; cambio: Partial<EstadoLab> }>;
  private contadores: ContadoresEnsayo = contadoresVacios();
  private marco: HTMLIFrameElement | null = null;
  private soltar: (() => void)[] = [];
  private subtitulador: Subtitulador | null = null;
  private reproductor: Reproductor | null = null;
  private audio: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private replaySegs: Segmento[] | null = null;
  private relojYT = { s: 0, t: 0, corriendo: false };
  private montado = false;
  private generacionFuente = 0;
  private insistir: ReturnType<typeof setInterval> | null = null;
  private ultimoFinRel = 0;

  constructor() {
    const id = nuevaSesion();
    this.sesion = crearStore<EstadoEnsayo, EventoEnsayo, EfectoEnsayo>((e, ev) => reducirEnsayo(e, ev), ensayoInicial(id));
    this.lab = crearStore<EstadoLab, { tipo: "fijar"; cambio: Partial<EstadoLab> }>((e, ev) => ({ ...e, ...ev.cambio }), {
      canal: this.crearCanal("v2", "vivo"),
      rango: null,
      reproductor: REPRODUCTOR_VACIO,
      reconocer: "navegador",
      avisoPista: null,
      proveedores: null,
      proveedor: "simulado",
      brief: BRIEF_POR_DEFECTO,
      velocidad: 1,
      replay: null,
      tMs: 0,
      mediciones: [],
      comparacion: { estado: "inactiva", corrida: null, resumenes: [], segmentos: 0, proveedor: "simulado", velocidad: 1 },
      logs: [],
      degradado: false,
    });
    this.sesion.alEfecto((ef) => this.efecto(ef));
  }

  get e() {
    return this.lab.obtener();
  }
  get s() {
    return this.sesion.obtener();
  }
  private fijar(cambio: Partial<EstadoLab>) {
    this.lab.despachar({ tipo: "fijar", cambio });
  }
  log = (texto: string, tipo: "info" | "error" = "info") => {
    this.fijar({ logs: [...this.e.logs.slice(-80), { t: Date.now(), texto, tipo }] });
  };

  private crearCanal(modo: ModoCanal, corrida: string) {
    return new Canal({
      modo,
      corrida,
      sesion: this.sesion?.obtener().sesion ?? "ensayo",
      proveedor: () => (this.lab ? this.e.proveedor : "simulado"),
      brief: () => (this.lab ? this.e.brief : BRIEF_POR_DEFECTO),
      contadores: this.contadores,
      alMedicion: (m) => this.fijar({ mediciones: [...this.e.mediciones, m].slice(-400) }),
      alLog: (t, tipo) => this.log(t, tipo),
    });
  }

  /* ---------------- ciclo de vida ---------------- */

  montar() {
    if (this.montado) return;
    this.montado = true;
    if (!this.e.canal.activo) this.fijar({ canal: this.crearCanal("v2", "vivo") });
    window.addEventListener("message", this.alMensajeReproductor);
    // Proveedor y brief: se LEEN (lg-modo, lg-brief) pero el ensayo nunca los escribe.
    fetch("/api/proveedores")
      .then((r) => r.json())
      .then((p: ProveedoresLab) => {
        if (!this.montado) return;
        const guardado = localStorage.getItem("lg-modo") as Modo | null;
        const proveedor: Modo =
          guardado && guardado !== "simulado" && p[guardado]?.disponible ? guardado : p.claude?.disponible ? "claude" : p.gpt?.disponible ? "gpt" : "simulado";
        this.fijar({ proveedores: p, proveedor });
      })
      .catch(() => {});
    try {
      const guardado = localStorage.getItem("lg-brief");
      if (guardado) this.fijar({ brief: BriefSchema.parse(JSON.parse(guardado)) });
    } catch {}
  }

  /** Al desmontar: todas las pistas, timers, listeners, pedidos y URLs temporales. */
  destruir() {
    this.montado = false;
    this.generacionFuente++;
    window.removeEventListener("message", this.alMensajeReproductor);
    this.soltarRecursos();
    this.e.canal.destruir();
    if (this.audioUrl) URL.revokeObjectURL(this.audioUrl);
    this.audioUrl = null;
    if (fuenteOcupada(this.s)) this.sesion.despachar({ tipo: "fuente/terminada", aviso: "Ensayo cerrado." });
  }

  /* ---------------- efectos de la sesión ---------------- */

  private efecto(ef: EfectoEnsayo) {
    switch (ef.tipo) {
      case "entregar":
        this.e.canal.recibir(ef.final, ef.final.epoch, this.finAudioPorSeq.get(ef.final.seq) ?? null);
        break;
      case "reiniciar-motor":
        // Después de una comparación queda en pantalla la corrida B: el ensayo vuelve a su canal propio.
        if (this.e.canal.estado.corrida !== "vivo" || !this.e.canal.activo) {
          this.e.canal.destruir();
          this.fijar({ canal: this.crearCanal("v2", "vivo") });
        } else this.e.canal.reiniciar();
        this.ultimoFinRel = ef.desdeMs;
        break;
      case "drenar":
        void this.drenar();
        break;
      case "soltar-recursos":
        this.soltarRecursos();
        break;
    }
  }
  private finAudioPorSeq = new Map<number, number>();

  private async drenar() {
    const gen = this.generacionFuente;
    // El reconocedor puede entregar el último final después de detenerse: espera limitada.
    await esperar(ESPERA_FINAL_MS);
    if (gen !== this.generacionFuente) return;
    this.e.canal.terminar();
    const t0 = performance.now();
    while (this.e.canal.ocupado() && performance.now() - t0 < ESPERA_DIRECTOR_MS) {
      await esperar(150);
      if (gen !== this.generacionFuente) return;
    }
    this.sesion.despachar({ tipo: "fuente/terminada" });
  }

  private soltarRecursos() {
    this.subtitulador?.detener();
    this.subtitulador = null;
    this.reproductor?.detener();
    this.reproductor = null;
    if (this.insistir) clearInterval(this.insistir);
    this.insistir = null;
    const fns = this.soltar.splice(0);
    for (const f of fns) {
      try {
        f();
      } catch {}
    }
  }

  /* ---------------- YouTube: reproductor oficial ---------------- */

  elegirVideo(rango: RangoYoutube | null) {
    if (fuenteOcupada(this.s)) return;
    const igual = rango && this.e.rango && rango.id === this.e.rango.id && rango.inicioS === this.e.rango.inicioS && rango.finS === this.e.rango.finS;
    if (igual) return;
    this.fijar({ rango, reproductor: REPRODUCTOR_VACIO });
  }

  /** El iframe se precarga apenas hay un video válido. Se le pide que avise sus estados. */
  registrarMarco = (el: HTMLIFrameElement | null) => {
    this.marco = el;
    if (!el) return;
    const saludar = () => {
      let n = 0;
      if (this.insistir) clearInterval(this.insistir);
      this.insistir = setInterval(() => {
        if (this.e.reproductor.listo || ++n > 20 || !this.marco) {
          if (this.insistir) clearInterval(this.insistir);
          this.insistir = null;
          return;
        }
        this.decir(ordenReproductor.escuchar());
      }, 500);
      this.decir(ordenReproductor.escuchar());
    };
    el.addEventListener("load", saludar);
  };

  private decir(msg: string) {
    this.marco?.contentWindow?.postMessage(msg, ORIGEN_YOUTUBE);
  }

  private alMensajeReproductor = (e: MessageEvent) => {
    const mensajes = leerMensajeReproductor(e, this.marco?.contentWindow ?? null);
    for (const m of mensajes) this.alReproductor(m);
  };

  private tiempoYT() {
    const r = this.relojYT;
    return r.corriendo ? r.s + (performance.now() - r.t) / 1000 : r.s;
  }

  private alReproductor(m: ReturnType<typeof leerMensajeReproductor>[number]) {
    const rp = this.e.reproductor;
    const ocupado = this.s.fuente === "youtube" && fuenteOcupada(this.s);
    switch (m.tipo) {
      case "listo":
        if (!rp.listo) this.fijar({ reproductor: { ...rp, listo: true } });
        break;
      case "autoplay-bloqueado":
        this.fijar({ reproductor: { ...rp, autoplayBloqueado: true } });
        if (ocupado) this.sesion.despachar({ tipo: "aviso", aviso: "El navegador bloqueó la reproducción automática: tocá play en el video." });
        break;
      case "error": {
        const texto = m.embedDenegado
          ? "El dueño del video no permite verlo embebido. Cargá su audio o un JSON LG-26."
          : `El reproductor falló (código ${m.codigo}). Cargá su audio o un JSON LG-26.`;
        this.fijar({ reproductor: { ...rp, error: texto, embedDenegado: m.embedDenegado } });
        this.log(`YouTube: ${texto}`, "error");
        if (ocupado) this.detener(texto);
        break;
      }
      case "tiempo": {
        const esperado = this.tiempoYT();
        const salto = ocupado && this.s.estado === "escuchando" && this.relojYT.corriendo && Math.abs(m.s - esperado) > 2.5;
        this.relojYT = { s: m.s, t: performance.now(), corriendo: this.relojYT.corriendo };
        if (Math.abs(rp.s - m.s) >= 0.25) this.fijar({ reproductor: { ...this.e.reproductor, s: m.s } });
        const r = this.e.rango;
        if (salto && r) {
          this.log(`Salto del reproductor a ${mmssDe(m.s)}: se reinicia desde ahí.`);
          this.sesion.despachar({ tipo: "fuente/salto", aMs: Math.max(0, (m.s - r.inicioS) * 1000) });
          this.ultimoFinRel = Math.max(0, (m.s - r.inicioS) * 1000);
        }
        if (ocupado && r?.finS != null && m.s >= r.finS - 0.15) {
          this.decir(ordenReproductor.pausa());
          this.detener(`Fin del rango (${mmssDe(r.finS)}).`);
        }
        break;
      }
      case "estado": {
        const previo = rp.estado;
        this.relojYT = { s: this.tiempoYT(), t: performance.now(), corriendo: m.estado === "reproduciendo" };
        if (m.estado === previo) break;
        this.fijar({ reproductor: { ...this.e.reproductor, estado: m.estado, autoplayBloqueado: m.estado === "reproduciendo" ? false : this.e.reproductor.autoplayBloqueado } });
        if (!ocupado) break;
        if (m.estado === "reproduciendo") {
          if (this.s.aviso?.startsWith("Si el video") || this.s.aviso?.startsWith("El navegador bloqueó")) this.sesion.despachar({ tipo: "aviso", aviso: null });
          if (this.s.estado === "pausada") this.sesion.despachar({ tipo: "fuente/reanudada" });
        } else if (m.estado === "pausa") this.sesion.despachar({ tipo: "fuente/pausada" });
        else if (m.estado === "fin") this.detener("Terminó el video.");
        break;
      }
    }
  }

  fijarReconocer(r: Reconocer) {
    if (!fuenteOcupada(this.s)) this.fijar({ reconocer: r });
  }

  /**
   * «Escuchar esta pestaña». Tiene que llamarse desde el clic (gesto del usuario): Chrome pide
   * elegir qué compartir. No se envía la imagen ni se mezcla el micrófono.
   */
  async escucharYoutube() {
    const rango = this.e.rango;
    if (!rango || fuenteOcupada(this.s)) return;
    this.sesion.despachar({ tipo: "fuente/pedida", fuente: "youtube" });
    const gen = ++this.generacionFuente;
    if (!window.isSecureContext) return this.rechazar("Hace falta HTTPS o localhost para escuchar la pestaña.");
    let captura: { pista: MediaStreamTrack; cerrar: () => void };
    try {
      captura = await escucharPestana();
    } catch (e) {
      const err = e as Error;
      return this.rechazar(
        err.name === "NotAllowedError"
          ? "No se compartió la pestaña. Volvé a tocar «Escuchar esta pestaña», elegí ESTA pestaña y dejá prendido «Compartir audio»."
          : err.message,
      );
    }
    // La promesa volvió tarde: el ensayo se cerró o se eligió otra cosa mientras Chrome preguntaba.
    if (gen !== this.generacionFuente || !this.montado) {
      captura.cerrar();
      return;
    }
    const { pista, cerrar } = captura;
    this.soltar.push(cerrar);
    // «Dejar de compartir» de Chrome.
    pista.addEventListener("ended", () => {
      if (gen === this.generacionFuente) this.detener("Dejaste de compartir la pestaña.");
    });
    this.avisarSoportePista();
    this.medirSenal(pista, gen);
    this.relojYT = { s: rango.inicioS, t: performance.now(), corriendo: false };
    this.sesion.despachar({ tipo: "fuente/activa", offsetMs: rango.inicioS * 1000, senal: "pista-muda" });
    this.ultimoFinRel = 0;
    const epoch = this.s.epoch;
    if (this.e.reconocer === "servidor") this.reconocerEnServidor(pista, gen);
    else this.reconocerEnNavegador(pista, epoch, gen);
    this.decir(ordenReproductor.ir(rango.inicioS));
    this.decir(ordenReproductor.play());
    this.log(`Escuchando ${rango.id} desde ${mmssDe(rango.inicioS)}${rango.finS != null ? ` hasta ${mmssDe(rango.finS)}` : ""}.`);
    // Si en 4 s no arrancó, puede estar bloqueado el autoplay.
    setTimeout(() => {
      if (gen === this.generacionFuente && this.e.reproductor.estado !== "reproduciendo" && fuenteOcupada(this.s))
        this.sesion.despachar({ tipo: "aviso", aviso: "Si el video no arrancó, tocá play en el reproductor." });
    }, 4000);
  }

  private rechazar(aviso: string) {
    this.sesion.despachar({ tipo: "fuente/rechazada", aviso });
    this.log(aviso, "error");
  }

  private avisarSoportePista() {
    const v = Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? 0);
    const aviso =
      this.e.reconocer === "servidor"
        ? null
        : !v
          ? "Este navegador no es Chrome: el reconocimiento puede ignorar la pista y escuchar el micrófono. No sirve para validar."
          : v < 135
            ? `Chrome ${v} no acepta una pista en el reconocimiento: escucharía el micrófono. Actualizá Chrome o usá la voz del servidor.`
            : null;
    this.fijar({ avisoPista: aviso });
  }

  /** Una pista compartida no es voz: se mide el nivel de la pestaña. */
  private medirSenal(pista: MediaStreamTrack, gen: number) {
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const fuente = ctx.createMediaStreamSource(new MediaStream([pista]));
    const analizador = ctx.createAnalyser();
    analizador.fftSize = 1024;
    fuente.connect(analizador);
    const datos = new Float32Array(analizador.fftSize);
    let silencioConTexto = 0;
    const intervalo = setInterval(() => {
      if (gen !== this.generacionFuente) return;
      analizador.getFloatTimeDomainData(datos);
      let suma = 0;
      for (const x of datos) suma += x * x;
      const rms = Math.sqrt(suma / datos.length);
      const senal = rms > UMBRAL_VOZ ? "voz" : "pista-muda";
      this.sesion.despachar({ tipo: "senal", senal });
      // Llega texto mientras la pestaña está en silencio: el reconocedor escucha otra cosa.
      if (senal === "pista-muda" && this.s.parcial) silencioConTexto++;
      else silencioConTexto = 0;
      if (silencioConTexto === 12 && this.e.reconocer === "navegador")
        this.fijar({ avisoPista: "Llega texto con la pestaña en silencio: el reconocimiento puede estar usando el micrófono." });
    }, 250);
    this.soltar.push(() => {
      clearInterval(intervalo);
      fuente.disconnect();
      void ctx.close().catch(() => {});
    });
  }

  private emitirFinal(seg: Segmento, epoch: number, finAudio: number | null = null) {
    // Tiempos relativos al recorte con el reloj del reproductor (para YouTube) o el del archivo.
    const recibidoMs = performance.now();
    if (finAudio !== null) this.finAudioPorSeq.set(this.s.seq + 1, finAudio);
    this.sesion.despachar({ tipo: "voz/final", epoch, segmento: seg, recibidoMs });
  }

  private reconocerEnNavegador(pista: MediaStreamTrack | undefined, epoch: number, gen: number) {
    const fuente = this.s.fuente;
    const sub = new Subtitulador(`${this.s.sesion}-${fuente}`, {
      alParcial: (t) => {
        if (gen === this.generacionFuente) this.sesion.despachar({ tipo: "voz/parcial", epoch: this.s.epoch, texto: t });
      },
      alFinal: (s) => {
        if (gen !== this.generacionFuente) return;
        const dur = Math.max(300, s.endMs - s.startMs);
        let fin = s.endMs;
        if (fuente === "youtube" && this.e.rango) fin = Math.max(0, Math.round((this.tiempoYT() - this.e.rango.inicioS) * 1000));
        const inicio = Math.max(this.ultimoFinRel, fin - dur);
        this.ultimoFinRel = fin;
        this.emitirFinal({ ...s, startMs: Math.round(inicio), endMs: Math.round(Math.max(fin, inicio)) }, this.s.epoch);
      },
      alError: (m) => this.log(m, "error"),
      alFalla: (codigo) => {
        if (gen !== this.generacionFuente) return;
        // Nunca se cambia al micrófono a escondidas: se avisa y se ofrece otra fuente.
        this.detener(
          codigo === "not-allowed" || codigo === "audio-capture"
            ? "El reconocimiento no pudo usar el audio. Probá la voz del servidor o cargá audio/JSON."
            : `El reconocimiento falló (${codigo}). Cargá audio o un JSON LG-26.`,
        );
      },
    });
    this.subtitulador = sub;
    void epoch;
    sub.iniciar(performance.now(), pista);
  }

  private reconocerEnServidor(pista: MediaStreamTrack, gen: number) {
    const control = new AbortController();
    this.soltar.push(() => control.abort());
    const motor: Motor = "openai";
    let n = 0;
    this.log("Voz del servidor: el audio de la pestaña se envía por tramos a /api/transcribir.");
    escuchar(
      control.signal,
      async (wav, desde) => {
        const segs = await pedirTranscripcion(wav, "pestana.wav", motor, control.signal);
        if (gen !== this.generacionFuente || control.signal.aborted) return;
        for (const s of segs) {
          const seg = { ...s, id: `srv-${++n}`, startMs: s.startMs + desde, endMs: s.endMs + desde, final: true };
          this.emitirFinal(seg, this.s.epoch);
        }
      },
      (error) => {
        if (gen === this.generacionFuente && error) this.detener(`Voz del servidor: ${error.message}. Cargá audio o un JSON LG-26.`);
      },
      { pista },
    ).catch((e) => {
      if (gen === this.generacionFuente) this.detener(`Voz del servidor: ${(e as Error).message}`);
    });
  }

  /* ---------------- micrófono (solo si se elige) ---------------- */

  iniciarMicro() {
    if (fuenteOcupada(this.s)) return;
    this.sesion.despachar({ tipo: "fuente/pedida", fuente: "micro" });
    const gen = ++this.generacionFuente;
    this.fijar({ avisoPista: null });
    this.sesion.despachar({ tipo: "fuente/activa", offsetMs: 0, senal: "sin-pista" });
    this.ultimoFinRel = 0;
    // Sin pista: el Subtitulador escucha el micrófono, como el estudio.
    this.reconocerEnNavegador(undefined, this.s.epoch, gen);
    this.log("Micrófono de ensayo: Chrome escucha y nada se transmite.");
  }

  /* ---------------- replay LG-26 y archivo ---------------- */

  cargarReplay(segs: Segmento[], nombre: string, audio: Blob | null = null) {
    if (fuenteOcupada(this.s)) return;
    if (this.audioUrl) URL.revokeObjectURL(this.audioUrl);
    this.audioUrl = audio ? URL.createObjectURL(audio) : null;
    this.replaySegs = segs;
    const duracionMs = segs.at(-1)?.endMs ?? 0;
    this.fijar({ replay: { nombre, segmentos: segs.length, duracionMs, url: this.audioUrl }, tMs: 0 });
    this.log(`Replay listo: ${nombre} · ${segs.length} frases · ${Math.round(duracionMs / 1000)} s.`);
  }

  registrarAudio = (el: HTMLAudioElement | null) => {
    this.audio = el;
  };

  reproducirReplay(fuente: FuenteEnsayo = "replay") {
    const segs = this.replaySegs;
    if (!segs?.length || fuenteOcupada(this.s)) return;
    this.sesion.despachar({ tipo: "fuente/pedida", fuente });
    const gen = ++this.generacionFuente;
    this.sesion.despachar({ tipo: "fuente/activa", offsetMs: 0, senal: this.audioUrl ? "voz" : "sin-pista" });
    const r = new Reproductor(segs, {
      // El fixture puede traer todo el texto: el director solo ve lo que ya «sonó».
      alSegmento: (s) => {
        if (gen === this.generacionFuente) this.emitirFinal(s, this.s.epoch, performance.now());
      },
      alTick: (t) => {
        if (Math.abs(t - this.e.tMs) > 200) this.fijar({ tMs: t });
      },
      alTerminar: () => {
        if (gen === this.generacionFuente) this.detener("Terminó el replay.");
      },
    });
    r.usarAudio(this.audioUrl ? this.audio : null);
    r.setVelocidad(this.e.velocidad);
    this.reproductor = r;
    void r.play().catch((e) => this.detener(`No pude reproducir: ${(e as Error).message}`));
  }

  fijarVelocidad(v: number) {
    this.fijar({ velocidad: v });
    this.reproductor?.setVelocidad(v);
  }

  /* ---------------- control común ---------------- */

  pausar() {
    if (this.s.estado !== "escuchando") return;
    if (this.s.fuente === "youtube") this.decir(ordenReproductor.pausa());
    else this.reproductor?.pause();
    this.sesion.despachar({ tipo: "fuente/pausada" });
  }

  reanudar() {
    if (this.s.estado !== "pausada") return;
    if (this.s.fuente === "youtube") this.decir(ordenReproductor.play());
    else void this.reproductor?.play();
    this.sesion.despachar({ tipo: "fuente/reanudada" });
  }

  /** Detener: se drena una vez el último final y queda la última escena. */
  detener(aviso?: string) {
    if (!fuenteOcupada(this.s) || this.s.estado === "drenando") return;
    if (aviso) this.log(aviso);
    if (this.s.estado === "preparando") {
      this.generacionFuente++;
      this.sesion.despachar({ tipo: "fuente/terminada", aviso });
      return;
    }
    if (this.s.fuente === "youtube") this.decir(ordenReproductor.pausa());
    this.reproductor?.pause();
    // Detener el reconocedor deja salir el último final; los recursos se sueltan al terminar.
    this.subtitulador?.detener();
    if (aviso) this.sesion.despachar({ tipo: "aviso", aviso });
    this.sesion.despachar({ tipo: "fuente/drenando" });
  }

  /** Repetir sin recargar: tablero, mundo y registro a cero. */
  reiniciar() {
    if (fuenteOcupada(this.s)) return;
    this.sesion.despachar({ tipo: "ensayo/reiniciado", sesion: nuevaSesion() });
    this.fijar({ mediciones: [], tMs: 0 });
    Object.assign(this.contadores, contadoresVacios());
  }

  fijarProveedor(p: Modo) {
    this.fijar({ proveedor: p });
  }
  fijarBrief(b: Brief) {
    this.fijar({ brief: b });
  }
  marcarDegradado(d: boolean) {
    if (d !== this.e.degradado) this.fijar({ degradado: d });
  }

  /* ---------------- registro y diagnóstico ---------------- */

  registro() {
    const r = this.e.rango;
    return registroDe(this.s, r && this.s.fuente === "youtube" ? { video: r.id, inicioS: r.inicioS, finS: r.finS } : {});
  }

  diagnostico(conTranscripcion = false) {
    const corridas = [...new Set(this.e.mediciones.map((m) => m.corrida))];
    const resumenes = this.e.comparacion.resumenes.length
      ? this.e.comparacion.resumenes
      : corridas.map((c) => resumirCorrida(c, this.e.mediciones, { ...this.contadores }));
    return exportarDiagnostico({
      version: "motor-v2-ensayo-1",
      proveedor: this.e.proveedor,
      simulado: this.e.proveedor === "simulado",
      velocidad: this.e.velocidad,
      mediciones: this.e.mediciones,
      resumenes,
      transcripcion: conTranscripcion ? this.s.finales.map((f) => ({ corrida: "vivo", seq: f.seq, texto: f.text })) : undefined,
    });
  }

  /* ---------------- comparación A/B honesta ---------------- */

  /**
   * Dos corridas sucesivas (nunca en paralelo) del MISMO registro de finales, con el mismo brief,
   * proveedor, velocidad y reloj virtual. A = V1 (política y esquema originales). B = V2.
   * El modelo solo ve lo que el reproductor ya emitió.
   */
  async comparar(segs: Segmento[]) {
    if (fuenteOcupada(this.s) || this.e.comparacion.estado === "corriendo" || !segs.length) return;
    const proveedor = this.e.proveedor;
    const velocidad = this.e.velocidad;
    const gen = ++this.generacionFuente;
    const vivo = this.e.canal;
    const resumenes: ResumenCorrida[] = [];
    this.fijar({ comparacion: { estado: "corriendo", corrida: "A", resumenes, segmentos: segs.length, proveedor, velocidad }, mediciones: [] });
    for (const [corrida, modo] of [
      ["A", "v1"],
      ["B", "v2"],
    ] as const) {
      const contadores = contadoresVacios();
      const canal = new Canal({
        modo,
        corrida,
        sesion: this.s.sesion,
        proveedor: () => proveedor,
        brief: () => this.e.brief,
        contadores,
        alMedicion: (m) => this.fijar({ mediciones: [...this.e.mediciones, m] }),
        alLog: (t, tipo) => this.log(`[${corrida}] ${t}`, tipo),
      });
      this.fijar({ canal, comparacion: { ...this.e.comparacion, corrida } });
      this.log(`Comparación: corrida ${corrida} (${modo.toUpperCase()}) sobre ${segs.length} frases.`);
      await new Promise<void>((listo) => {
        const r = new Reproductor(segs, {
          alSegmento: (s) => {
            if (gen === this.generacionFuente) canal.recibir(s, 0, performance.now());
          },
          alTick: () => {},
          alTerminar: () => listo(),
        });
        r.setVelocidad(velocidad);
        this.reproductor = r;
        this.soltar.push(() => listo());
        void r.play();
      });
      if (gen !== this.generacionFuente) break;
      canal.terminar();
      const t0 = performance.now();
      while (canal.ocupado() && performance.now() - t0 < ESPERA_DIRECTOR_MS) await esperar(150);
      // Margen para que se dibuje el último cambio.
      await esperar(2500);
      resumenes.push(resumirCorrida(corrida, this.e.mediciones, { ...contadores }));
      this.fijar({ comparacion: { ...this.e.comparacion, resumenes: [...resumenes] } });
      if (corrida === "A") canal.destruir();
      else {
        // La corrida V2 queda en pantalla: es la última escena.
        vivo.destruir();
      }
    }
    this.reproductor = null;
    const cancelada = gen !== this.generacionFuente;
    this.fijar({ comparacion: { ...this.e.comparacion, estado: cancelada ? "cancelada" : "lista", corrida: null } });
    if (cancelada) this.fijar({ canal: this.crearCanal("v2", "vivo") });
  }

  cancelarComparacion() {
    if (this.e.comparacion.estado !== "corriendo") return;
    this.generacionFuente++;
    this.soltarRecursos();
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
