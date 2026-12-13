import {
  esAlucinacion,
  escuchaInicial,
  motorActivo,
  ordenDeMotores,
  reducirEscucha,
  vistaEscucha,
  type EstadoEscucha,
  type EventoEscucha,
  type MotorVoz,
  type VistaEscucha,
} from "@/core/dominio/escucha";
import { VozElevenLabs } from "@/core/adaptadores/voz-elevenlabs";
import { aWav } from "./audio";
import type { Segmento } from "./segmento";
import { reconocimientoDisponible, Subtitulador } from "./vivo";

/**
 * Escucha del speaker en vivo. Elige por dónde transcribir (ElevenLabs en vivo, reconocimiento
 * del navegador o tramos por servidor), vigila que el texto llegue y cambia de motor si no llega.
 * Las reglas están en `src/core/dominio/escucha.ts`; acá solo se ejecutan.
 */

export type { VistaEscucha } from "@/core/dominio/escucha";

/** Celulares y tabletas: ahí el reconocimiento del navegador compite por el micrófono con la grabación. */
export function esMovil(): boolean {
  if (typeof navigator === "undefined") return false;
  const datos = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (datos?.mobile) return true;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  // iPadOS se presenta como Mac: se lo reconoce por la pantalla táctil.
  return /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

type EventosVoz = {
  alParcial: (texto: string) => void;
  alFinal: (s: Segmento) => void;
  alFalla: (motivo: string) => void;
};

const TASA = 16000;
/** Fallas de red seguidas antes de dar el servidor por caído. */
const FALLAS_SEGUIDAS = 3;
/** Tramos esperando respuesta: si se acumulan, el servidor no alcanza el ritmo y se tiran los viejos. */
const MAX_PENDIENTES = 4;

type RespuestaTramo = { error?: string; codigo?: string; segmentos?: Segmento[] };
export type PedirTramo = (wav: Blob, previo: string, signal: AbortSignal) => Promise<{ status: number; datos: RespuestaTramo }>;

const pedirPorHttp: PedirTramo = async (wav, previo, signal) => {
  const fd = new FormData();
  fd.append("audio", wav, "tramo.wav");
  if (previo) fd.append("previo", previo);
  const res = await fetch("/api/transcribir/vivo", { method: "POST", body: fd, signal });
  let datos: RespuestaTramo = {};
  try {
    datos = await res.json();
  } catch {}
  return { status: res.status, datos };
};

/**
 * Cola de tramos de voz → frases. Separada del audio del navegador para poder probarla:
 * recibe muestras a 16 kHz y devuelve segmentos con los tiempos de la charla.
 */
export class ColaDeTramos {
  private cola: { audio: Float32Array; desdeMs: number }[] = [];
  private ocupado = false;
  private fallas = 0;
  private previo = "";
  private n = 0;
  private control = new AbortController();
  private caida = false;

  constructor(
    private sessionId: string,
    private eventos: EventosVoz,
    private pedir: PedirTramo = pedirPorHttp,
    private codificar: (m: Float32Array) => Blob = aWav,
  ) {}

  /** Tramos esperando o en vuelo. */
  get pendientes() {
    return this.cola.length + (this.ocupado ? 1 : 0);
  }

  agregar(audio: Float32Array, desdeMs: number) {
    if (this.caida) return;
    this.cola.push({ audio, desdeMs });
    // En vivo, texto viejo no sirve: si se atrasa, se pierde lo más antiguo, no lo último.
    while (this.cola.length > MAX_PENDIENTES) this.cola.shift();
    this.eventos.alParcial("…");
    void this.atender();
  }

  detener() {
    this.caida = true;
    this.cola = [];
    this.control.abort();
  }

  private async atender() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      while (this.cola.length && !this.caida) {
        const tramo = this.cola.shift()!;
        await this.transcribir(tramo.audio, tramo.desdeMs);
      }
    } finally {
      this.ocupado = false;
      if (!this.caida && !this.cola.length) this.eventos.alParcial("");
    }
  }

  private caer(motivo: string) {
    if (this.caida) return;
    this.caida = true;
    this.cola = [];
    this.eventos.alFalla(motivo);
  }

  private async transcribir(audio: Float32Array, desdeMs: number) {
    let r: Awaited<ReturnType<PedirTramo>>;
    try {
      r = await this.pedir(this.codificar(audio), this.previo, this.control.signal);
    } catch (e) {
      if (this.control.signal.aborted) return;
      if (++this.fallas >= FALLAS_SEGUIDAS) this.caer(`Sin conexión con el servidor de transcripción (${(e as Error).message}).`);
      return;
    }
    if (this.caida) return;
    if (r.status === 429) return; // Límite de pedidos: se pierde este tramo y sigue.
    if (r.status >= 400) {
      // 401/403/503 (sesión, llave, sin clave, IA apagada) no se arreglan reintentando.
      const definitiva = r.status === 401 || r.status === 403 || r.status === 503 || r.status === 404;
      if (definitiva || ++this.fallas >= FALLAS_SEGUIDAS) this.caer(r.datos.error ?? `El servidor de transcripción respondió ${r.status}.`);
      return;
    }
    this.fallas = 0;
    for (const s of r.datos.segmentos ?? []) {
      const texto = s.text.trim();
      if (!texto || esAlucinacion(texto)) continue;
      this.previo = `${this.previo} ${texto}`.slice(-400).trim();
      this.eventos.alFinal({
        id: `vivo-s${++this.n}`,
        sessionId: this.sessionId,
        startMs: Math.round(desdeMs + s.startMs),
        endMs: Math.round(desdeMs + Math.max(s.endMs, s.startMs)),
        // Whisper ya puntúa: no se inventa un punto donde el tramo cortó la frase.
        text: texto,
        final: true,
      });
    }
  }
}

/** Captura el audio del stream del estudio (el mismo que graba el reel) y lo manda por tramos. */
class VozPorServidor {
  private ctx: AudioContext | null = null;
  private nodo: AudioWorkletNode | null = null;
  private cola: ColaDeTramos;
  private detenido = false;

  constructor(
    sessionId: string,
    private stream: MediaStream,
    private t0: number,
    private eventos: EventosVoz,
  ) {
    this.cola = new ColaDeTramos(sessionId, eventos);
  }

  async iniciar() {
    try {
      if (!this.stream.getAudioTracks().length) throw new Error("no hay micrófono abierto");
      const ctx = new AudioContext();
      this.ctx = ctx;
      await ctx.audioWorklet.addModule("/escucha.js");
      if (this.detenido) return void ctx.close();
      await ctx.resume();
      const nodo = new AudioWorkletNode(ctx, "escucha");
      // El contexto arranca ahora: los tiempos del worklet se cuentan desde acá.
      const desfase = performance.now() - this.t0;
      nodo.port.onmessage = ({ data }: MessageEvent<{ audio: Float32Array; desde: number } | null>) => {
        if (!data || this.detenido) return;
        this.cola.agregar(data.audio, desfase + (data.desde / TASA) * 1000);
      };
      nodo.onprocessorerror = () => this.eventos.alFalla("Falló la captura de audio.");
      // Sin salida audible: el nodo solo necesita que el grafo corra.
      const mudo = ctx.createGain();
      mudo.gain.value = 0;
      ctx.createMediaStreamSource(this.stream).connect(nodo).connect(mudo).connect(ctx.destination);
      this.nodo = nodo;
    } catch (e) {
      if (!this.detenido) this.eventos.alFalla(`No pude capturar el audio (${(e as Error).message}).`);
    }
  }

  detener() {
    this.detenido = true;
    this.cola.detener();
    this.nodo?.disconnect();
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();
    this.eventos.alParcial("");
  }
}

type Opciones = {
  /** El stream del estudio (cámara + micrófono). */
  stream: () => MediaStream | null;
  /** El servidor tiene clave para transcribir. */
  servidor: boolean;
  /** El servidor emite tokens de ElevenLabs en vivo (ELEVENLABS_API_KEY). */
  tiempoReal?: boolean;
  /** Glosario y tema del brief: contexto para ElevenLabs (keyterms y texto previo). */
  contexto?: () => { glosario: string[]; tema: string };
  /** Fuerza el orden de motores (pruebas y elección manual). */
  motores?: MotorVoz[];
};

type Eventos = {
  alParcial: (texto: string) => void;
  alFinal: (s: Segmento) => void;
  alEstado: (v: VistaEscucha) => void;
  alLog: (texto: string, tipo?: "info" | "error") => void;
};

export class Escucha {
  private estado: EstadoEscucha;
  private motor: { detener: () => void } | null = null;
  private pulso: ReturnType<typeof setInterval> | null = null;
  private ultimaVista = "";
  private t0 = 0;
  private movil = esMovil();

  constructor(
    private sessionId: string,
    private opciones: Opciones,
    private eventos: Eventos,
  ) {
    const motores =
      opciones.motores ??
      ordenDeMotores({ movil: this.movil, reconocimiento: reconocimientoDisponible(), servidor: opciones.servidor, tiempoReal: opciones.tiempoReal });
    this.estado = escuchaInicial(motores, performance.now());
  }

  iniciar(t0 = performance.now()) {
    this.t0 = t0;
    this.estado = { ...this.estado, inicioMs: performance.now() };
    const motor = motorActivo(this.estado);
    if (motor) this.arrancar(motor);
    else this.eventos.alLog(this.estado.motivo ?? "No hay cómo transcribir.", "error");
    this.pulso = setInterval(() => this.publicar(), 500);
    this.publicar();
  }

  /** Muestra del medidor del micrófono (0–1). Llamar unas 10 veces por segundo. */
  nivel(nivel: number) {
    this.despachar({ tipo: "nivel", nivel, ahora: performance.now() });
  }

  /**
   * El audio del estudio cambió de fuente (micrófono de la PC ↔ del celular): la transcripción
   * por servidor se engancha al stream nuevo. El reconocimiento del navegador no usa el stream.
   */
  reengancharAudio() {
    if (!this.motor || motorActivo(this.estado) !== "servidor") return;
    this.motor.detener();
    this.arrancar("servidor");
  }

  detener() {
    if (this.pulso) clearInterval(this.pulso);
    this.pulso = null;
    this.motor?.detener();
    this.motor = null;
    this.eventos.alParcial("");
  }

  private despachar(ev: EventoEscucha) {
    const { estado, cambiarA } = reducirEscucha(this.estado, ev);
    this.estado = estado;
    if (cambiarA) {
      this.eventos.alLog(`Voz: ${estado.motivo ?? "el motor falló"} Paso a ${cambiarA === "servidor" ? "transcripción por servidor" : "reconocimiento del navegador"}.`, "error");
      this.motor?.detener();
      this.arrancar(cambiarA);
    } else if (ev.tipo === "falla" && estado.caido) {
      this.eventos.alLog(`Voz: sin transcripción. ${estado.motivo ?? ""}`, "error");
      this.motor?.detener();
      this.motor = null;
    }
    if (ev.tipo !== "nivel" || cambiarA) this.publicar();
  }

  /** Motor activo ahora (para pruebas y el registro). */
  get motorActivo(): MotorVoz | null {
    return motorActivo(this.estado);
  }

  private publicar() {
    const v = vistaEscucha(this.estado, performance.now());
    const firma = `${v.salud}|${v.motor}|${v.detalle}|${v.respaldo}`;
    if (firma === this.ultimaVista) return;
    this.ultimaVista = firma;
    this.eventos.alEstado(v);
  }

  private arrancar(motor: MotorVoz) {
    const texto = () => this.despachar({ tipo: "texto", ahora: performance.now() });
    const eventos: EventosVoz = {
      alParcial: (t) => {
        // «…» es el aviso de que hay un tramo en camino, no texto del motor.
        if (t && t !== "…") texto();
        this.eventos.alParcial(t);
      },
      alFinal: (s) => {
        texto();
        this.eventos.alFinal(s);
      },
      alFalla: (motivo) => this.despachar({ tipo: "falla", motor, motivo, ahora: performance.now() }),
    };
    if (motor === "navegador") {
      const sub = new Subtitulador(
        this.sessionId,
        {
          alParcial: eventos.alParcial,
          alFinal: eventos.alFinal,
          alError: (m) => this.eventos.alLog(m, "error"),
          alFalla: (codigo) => eventos.alFalla(MOTIVOS[codigo] ?? `El reconocimiento del navegador falló (${codigo}).`),
        },
        { movil: this.movil },
      );
      sub.iniciar(this.t0);
      this.motor = sub;
      this.eventos.alLog("Voz: reconocimiento del navegador.");
      return;
    }
    const stream = this.opciones.stream();
    if (!stream) return eventos.alFalla("No hay micrófono abierto.");
    if (motor === "elevenlabs") {
      const ctx = this.opciones.contexto?.();
      const voz = new VozElevenLabs(
        this.sessionId,
        stream,
        this.t0,
        {
          ...eventos,
          alLatencia: (latencia) => this.despachar({ tipo: "latencia", motor, latencia }),
          alLog: this.eventos.alLog,
        },
        { idioma: "es", glosario: ctx?.glosario ?? [], tema: ctx?.tema ?? "" },
      );
      voz.iniciar();
      this.motor = voz;
      return;
    }
    const voz = new VozPorServidor(this.sessionId, stream, this.t0, eventos);
    void voz.iniciar();
    this.motor = voz;
    this.eventos.alLog("Voz: transcripción por servidor, en tramos de pocos segundos.");
  }
}

const MOTIVOS: Record<string, string> = {
  "not-allowed": "El navegador no dejó usar el reconocimiento de voz.",
  "service-not-allowed": "Este navegador tiene apagado el reconocimiento de voz.",
  "audio-capture": "El reconocimiento del navegador no pudo tomar el micrófono (lo está usando la grabación).",
  network: "El reconocimiento del navegador no tiene conexión con su servicio.",
  "language-not-supported": "El reconocimiento del navegador no tiene español.",
};
