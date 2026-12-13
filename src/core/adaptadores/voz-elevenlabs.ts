import {
  aPcm16,
  crearRemuestreador,
  esperaReconexion,
  frasesIniciales,
  keytermsDe,
  leerMensajeScribe,
  MAX_RECONEXIONES,
  mensajeAudio,
  mensajeKeyterms,
  pcm16ABase64,
  previoDe,
  reaccionAError,
  reducirFrases,
  RENOVAR_TOKEN_MS,
  SCRIBE_MUESTRAS_POR_PEDAZO,
  SCRIBE_TASA,
  urlScribe,
  type EstadoFrases,
  type EventoFrases,
  type LatenciaVoz,
  type Segmento,
} from "../dominio";

/**
 * Voz con ElevenLabs Scribe v2 Realtime: el navegador abre el WebSocket con un token de un
 * solo uso que emite `/api/transcribir/token` (la clave nunca sale del servidor), manda el
 * audio de la misma pista que graba el reel (PCM 16 kHz) y recibe parciales y frases cerradas.
 *
 * Dos piezas, para poder probar la conexión sin navegador:
 * - `ConexionScribe`: token, socket, reconexión con espera creciente y token nuevo, armado de
 *   frases (reglas puras en `dominio/scribe.ts`). Recibe el socket y el token por inyección.
 * - `VozElevenLabs`: la captura (AudioWorklet → re-muestreo → PCM 16 bits) + la conexión.
 */

/** Lo mínimo de un WebSocket que se usa (el del navegador lo cumple; los tests usan uno falso). */
export type SocketScribe = {
  readonly readyState: number;
  send(datos: string): void;
  close(codigo?: number, motivo?: string): void;
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number; reason: string }) => void) | null;
  onerror: ((e: unknown) => void) | null;
};

export type TokenScribe = { token: string; url: string; modelo: string };

export class ErrorToken extends Error {
  constructor(
    mensaje: string,
    /** No se arregla reintentando (sin clave, sin permiso, IA apagada). */
    readonly definitivo: boolean,
  ) {
    super(mensaje);
  }
}

export type OyenteScribe = {
  alParcial: (texto: string) => void;
  alFinal: (s: Segmento) => void;
  /** ElevenLabs no va a andar en esta charla: el vigía pasa al siguiente motor. */
  alFalla: (motivo: string) => void;
  alLatencia?: (l: LatenciaVoz) => void;
  alLog?: (texto: string, tipo?: "info" | "error") => void;
};

export type DepsScribe = {
  pedirToken: (signal: AbortSignal) => Promise<TokenScribe>;
  abrirSocket: (url: string) => SocketScribe;
  /** Tiempo de charla en ms (performance.now() - t0). */
  ahora: () => number;
  azar?: () => number;
};

export type OpcionesScribe = {
  idioma?: string;
  /** Glosario del brief: se manda como keyterms. */
  glosario?: string[];
  /** Tema de la charla: contexto del primer pedazo (`previous_text`). */
  tema?: string;
};

const ABIERTO = 1;
/** Sin `session_started` en este tiempo, la conexión se da por mala. */
const ESPERA_SESION_MS = 8000;
/** Audio guardado mientras se reconecta (para no perder las palabras del corte). */
const MAX_COLA_PEDAZOS = 50; // 5 s
const TICK_MS = 150;

const MOTIVOS: Record<string, string> = {
  auth_error: "ElevenLabs rechazó la autenticación del token.",
  quota_exceeded: "ElevenLabs: se terminó la cuota de transcripción de la cuenta.",
  unaccepted_terms: "ElevenLabs: falta aceptar los términos de Speech-to-Text en la cuenta.",
};

type Estado = "inactiva" | "conectando" | "abierta" | "esperando" | "caida" | "detenida";

export class ConexionScribe {
  private estado: Estado = "inactiva";
  private socket: SocketScribe | null = null;
  private frases: EstadoFrases;
  private cola: { pcm: Int16Array; desdeMs: number }[] = [];
  private primerPedazo = true;
  private intentos = 0;
  private sinExtras = false;
  private reserva: { token: Promise<TokenScribe>; pedido: number } | null = null;
  private control = new AbortController();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private tick: ReturnType<typeof setInterval> | null = null;
  private ultimoFinal = "";
  private keyterms: string[];
  /** Conexiones abiertas en esta charla (para el registro y las pruebas). */
  conexiones = 0;

  constructor(
    sessionId: string,
    private oyente: OyenteScribe,
    private deps: DepsScribe,
    private opciones: OpcionesScribe = {},
  ) {
    this.frases = frasesIniciales(sessionId);
    this.keyterms = keytermsDe(opciones.glosario ?? []);
  }

  get abierta() {
    return this.estado === "abierta";
  }

  iniciar() {
    if (this.estado !== "inactiva") return;
    this.tick = setInterval(() => this.reducir({ tipo: "tick", ahoraMs: this.deps.ahora() }), TICK_MS);
    void this.conectar();
  }

  /** Pedazo de audio PCM 16 kHz (idealmente 100 ms) y el tiempo de charla de su primera muestra. */
  audio(pcm: Int16Array, desdeMs: number) {
    if (this.estado === "caida" || this.estado === "detenida") return;
    if (this.estado === "abierta" && this.socket?.readyState === ABIERTO) return this.mandar(pcm, desdeMs);
    this.cola.push({ pcm, desdeMs });
    while (this.cola.length > MAX_COLA_PEDAZOS) this.cola.shift();
  }

  detener() {
    if (this.estado === "detenida") return;
    this.estado = "detenida";
    this.limpiar();
    this.oyente.alParcial("");
  }

  /* ---------------- conexión ---------------- */

  private async conectar() {
    if (this.estado === "detenida" || this.estado === "caida") return;
    this.estado = "conectando";
    let token: TokenScribe;
    try {
      token = await this.tomarToken();
    } catch (e) {
      if ((this.estado as Estado) === "detenida") return;
      if (e instanceof ErrorToken && e.definitivo) return this.caer(e.message);
      return this.reintentar(`No pude pedir el token de ElevenLabs (${(e as Error).message}).`);
    }
    if (this.estado !== "conectando") return;
    let socket: SocketScribe;
    try {
      socket = this.deps.abrirSocket(
        urlScribe(token.url, { token: token.token, modelo: token.modelo, idioma: this.opciones.idioma ?? "es" }),
      );
    } catch (e) {
      return this.reintentar(`No pude abrir el WebSocket de ElevenLabs (${(e as Error).message}).`);
    }
    this.socket = socket;
    this.conexiones++;
    this.primerPedazo = true;
    // Ya se usó el token: se pide el de la próxima reconexión, así no hay que esperarlo.
    this.renovarReserva();
    const espera = this.programar(() => {
      if (this.socket === socket && this.estado === "conectando") {
        this.oyente.alLog?.("ElevenLabs en vivo: la sesión no arrancó a tiempo, reconecto.", "error");
        this.cerrarSocket();
        this.reintentar("ElevenLabs no confirmó la sesión.");
      }
    }, ESPERA_SESION_MS);

    socket.onmessage = (e) => {
      if (this.socket !== socket) return;
      const m = leerMensajeScribe(typeof e.data === "string" ? e.data : String(e.data));
      if (!m) return;
      if (m.tipo === "sesion") {
        clearTimeout(espera);
        this.alAbrir(socket);
        return;
      }
      if (m.tipo === "error") return this.alError(m.codigo, m.mensaje);
      if (m.tipo === "aviso") {
        if (m.codigo === "keyterms_update_rejected") this.oyente.alLog?.(`ElevenLabs no aceptó el glosario (${m.mensaje}).`, "error");
        return;
      }
      if (m.texto.trim()) this.intentos = 0;
      this.reducir({ tipo: "mensaje", m, ahoraMs: this.deps.ahora() });
    };
    socket.onclose = (e) => {
      if (this.socket !== socket) return;
      clearTimeout(espera);
      this.socket = null;
      if (this.estado === "detenida" || this.estado === "caida") return;
      this.reintentar(`ElevenLabs cerró la conexión (${e.code}${e.reason ? `: ${e.reason}` : ""}).`);
    };
    socket.onerror = () => {
      // El navegador no da detalles; el cierre llega después por onclose.
    };
  }

  private alAbrir(socket: SocketScribe) {
    this.estado = "abierta";
    const primero = this.cola[0]?.desdeMs ?? this.deps.ahora();
    this.reducir({ tipo: "conectada", desfaseMs: primero });
    this.oyente.alLog?.(this.conexiones > 1 ? `ElevenLabs en vivo: reconectado (conexión ${this.conexiones}).` : "Voz: ElevenLabs en vivo (Scribe v2 Realtime).");
    if (this.keyterms.length && !this.sinExtras) socket.send(mensajeKeyterms(this.keyterms));
    const cola = this.cola;
    this.cola = [];
    for (const p of cola) this.mandar(p.pcm, p.desdeMs);
  }

  private mandar(pcm: Int16Array, desdeMs: number) {
    const s = this.socket;
    if (!s || s.readyState !== ABIERTO) {
      this.cola.push({ pcm, desdeMs });
      return;
    }
    let previo: string | undefined;
    if (this.primerPedazo) {
      this.primerPedazo = false;
      // Al reconectar, lo último que se dijo; al empezar, el tema. Nada si el pedido molestó.
      if (!this.sinExtras) previo = previoDe(this.ultimoFinal || this.opciones.tema || "") || undefined;
    }
    s.send(mensajeAudio(pcm16ABase64(pcm), previo));
  }

  private alError(codigo: string, mensaje: string) {
    const reaccion = reaccionAError(codigo);
    if (reaccion === "ignorar") return;
    this.oyente.alLog?.(`ElevenLabs en vivo: ${codigo}${mensaje && mensaje !== codigo ? ` (${mensaje})` : ""}.`, "error");
    if (reaccion === "definitivo") return this.caer(MOTIVOS[codigo] ?? `ElevenLabs: ${mensaje || codigo}.`);
    if (reaccion === "sin-extras") {
      if (this.sinExtras) return this.caer(`ElevenLabs rechazó el pedido (${mensaje || codigo}).`);
      this.sinExtras = true;
    }
    this.cerrarSocket();
    // Fin del tiempo de la sesión o un rato largo en silencio: no son fallas, no cuentan.
    if (codigo === "session_time_limit_exceeded") return this.reintentar(mensaje || codigo, { contar: false, ms: 0 });
    if (codigo === "insufficient_audio_activity") return this.reintentar(mensaje || codigo, { contar: false, ms: 1000 });
    this.reintentar(mensaje || codigo);
  }

  private reintentar(motivo: string, o: { contar?: boolean; ms?: number } = {}) {
    if (this.estado === "detenida" || this.estado === "caida") return;
    this.estado = "esperando";
    if (o.contar !== false && ++this.intentos > MAX_RECONEXIONES) {
      return this.caer(`ElevenLabs en vivo se cortó ${MAX_RECONEXIONES + 1} veces seguidas (${motivo})`);
    }
    const ms = o.ms ?? esperaReconexion(this.intentos - 1, this.deps.azar?.() ?? 0.5);
    this.oyente.alLog?.(`ElevenLabs en vivo: ${motivo} Reintento en ${(ms / 1000).toFixed(1).replace(".", ",")} s.`, "error");
    this.programar(() => void this.conectar(), ms);
  }

  private caer(motivo: string) {
    if (this.estado === "detenida" || this.estado === "caida") return;
    this.estado = "caida";
    this.limpiar();
    this.oyente.alParcial("");
    this.oyente.alFalla(motivo);
  }

  /* ---------------- token ---------------- */

  private tomarToken(): Promise<TokenScribe> {
    const r = this.reserva;
    this.reserva = null;
    // La reserva vieja puede estar vencida (15 min sin usar): se pide una nueva.
    if (r && Date.now() - r.pedido < RENOVAR_TOKEN_MS) {
      return r.token.catch(() => this.deps.pedirToken(this.control.signal));
    }
    return this.deps.pedirToken(this.control.signal);
  }

  private renovarReserva() {
    const token = this.deps.pedirToken(this.control.signal);
    token.catch(() => {}); // si falla, al reconectar se pide otro
    this.reserva = { token, pedido: Date.now() };
  }

  /* ---------------- utilidades ---------------- */

  private reducir(ev: EventoFrases) {
    const { estado, salidas } = reducirFrases(this.frases, ev);
    this.frases = estado;
    for (const s of salidas) {
      if (s.tipo === "parcial") this.oyente.alParcial(s.texto);
      else if (s.tipo === "final") {
        this.ultimoFinal = `${this.ultimoFinal} ${s.segmento.text}`.slice(-200);
        this.oyente.alFinal(s.segmento);
      } else this.oyente.alLatencia?.(s.latencia);
    }
  }

  private programar(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
    return t;
  }

  private cerrarSocket() {
    const s = this.socket;
    this.socket = null;
    if (!s) return;
    s.onmessage = s.onclose = s.onerror = s.onopen = null;
    try {
      s.close(1000, "fin");
    } catch {}
  }

  private limpiar() {
    this.control.abort();
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    this.cerrarSocket();
    this.cola = [];
    this.reserva = null;
  }
}

/* ---------------- navegador ---------------- */

/** Token por nuestra ruta (con la guardia de rol estudio y su propio límite de tasa). */
export async function pedirTokenHttp(signal: AbortSignal): Promise<TokenScribe> {
  const res = await fetch("/api/transcribir/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    signal,
    cache: "no-store",
  });
  let datos: Partial<TokenScribe> & { error?: string } = {};
  try {
    datos = await res.json();
  } catch {}
  if (!res.ok || !datos.token || !datos.url) {
    const definitivo = [401, 403, 404, 501, 503].includes(res.status);
    throw new ErrorToken(datos.error ?? `el servidor respondió ${res.status}`, definitivo);
  }
  return { token: datos.token, url: datos.url, modelo: datos.modelo ?? "" };
}

/**
 * Captura de la pista de audio del stream del estudio (la misma que graba el reel) como PCM
 * 16 kHz en pedazos de 100 ms. El worklet solo junta muestras; el re-muestreo es del dominio.
 */
export class CapturaPcm {
  private ctx: AudioContext | null = null;
  private nodo: AudioWorkletNode | null = null;
  private detenida = false;

  constructor(
    private stream: MediaStream,
    private t0: number,
    private alPedazo: (pcm: Int16Array, desdeMs: number) => void,
    private alFalla: (motivo: string) => void,
  ) {}

  async iniciar() {
    try {
      if (!this.stream.getAudioTracks().length) throw new Error("no hay micrófono abierto");
      const ctx = new AudioContext();
      this.ctx = ctx;
      await ctx.audioWorklet.addModule("/escucha-pcm.js");
      if (this.detenida) return void ctx.close();
      await ctx.resume();
      const nodo = new AudioWorkletNode(ctx, "escucha-pcm");
      const remuestreo = crearRemuestreador(ctx.sampleRate, SCRIBE_TASA);
      // Tiempo de charla de la muestra 0 del contexto.
      const desfase = performance.now() - this.t0;
      let acumulado = new Float32Array(0);
      let entregadas = 0;
      nodo.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (this.detenida || !(data instanceof Float32Array)) return;
        const nuevas = remuestreo.procesar(data);
        const junto = new Float32Array(acumulado.length + nuevas.length);
        junto.set(acumulado);
        junto.set(nuevas, acumulado.length);
        let i = 0;
        for (; i + SCRIBE_MUESTRAS_POR_PEDAZO <= junto.length; i += SCRIBE_MUESTRAS_POR_PEDAZO) {
          const pedazo = junto.subarray(i, i + SCRIBE_MUESTRAS_POR_PEDAZO);
          this.alPedazo(aPcm16(pedazo), desfase + (entregadas / SCRIBE_TASA) * 1000);
          entregadas += SCRIBE_MUESTRAS_POR_PEDAZO;
        }
        acumulado = junto.slice(i);
      };
      nodo.onprocessorerror = () => this.alFalla("Falló la captura de audio.");
      // Sin salida audible: el nodo solo necesita que el grafo corra.
      const mudo = ctx.createGain();
      mudo.gain.value = 0;
      ctx.createMediaStreamSource(this.stream).connect(nodo).connect(mudo).connect(ctx.destination);
      this.nodo = nodo;
    } catch (e) {
      if (!this.detenida) this.alFalla(`No pude capturar el audio (${(e as Error).message}).`);
    }
  }

  detener() {
    this.detenida = true;
    this.nodo?.disconnect();
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();
  }
}

/** ElevenLabs en vivo sobre el stream del estudio: captura + conexión. */
export class VozElevenLabs {
  private conexion: ConexionScribe;
  private captura: CapturaPcm;

  constructor(
    sessionId: string,
    stream: MediaStream,
    t0: number,
    oyente: OyenteScribe,
    opciones: OpcionesScribe = {},
    deps: Partial<DepsScribe> = {},
  ) {
    this.conexion = new ConexionScribe(sessionId, oyente, {
      pedirToken: deps.pedirToken ?? pedirTokenHttp,
      abrirSocket: deps.abrirSocket ?? ((url) => new WebSocket(url) as unknown as SocketScribe),
      ahora: deps.ahora ?? (() => performance.now() - t0),
      azar: deps.azar ?? Math.random,
    }, opciones);
    this.captura = new CapturaPcm(stream, t0, (pcm, desde) => this.conexion.audio(pcm, desde), (m) => {
      this.detener();
      oyente.alFalla(m);
    });
  }

  iniciar() {
    this.conexion.iniciar();
    void this.captura.iniciar();
  }

  detener() {
    this.captura.detener();
    this.conexion.detener();
  }
}
