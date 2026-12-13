import { z } from "zod";
import { esAlucinacion, type LatenciaVoz } from "./escucha";
import type { Palabra, Segmento } from "./segmento";

/**
 * ElevenLabs Scribe v2 Realtime (Speech-to-Text por WebSocket): el protocolo y las reglas
 * puras para convertir sus mensajes en `Segmento` de la charla. El adaptador que abre el
 * socket y captura el micrófono está en `src/core/adaptadores/voz-elevenlabs.ts`.
 *
 * Documentación leída (13/12/2026):
 * - https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
 * - https://elevenlabs.io/docs/api-reference/tokens/create
 * - https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/transcripts-and-commit-strategies.md
 *
 * Lo que dice la doc y se usa acá:
 * - `wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=…&token=…&audio_format=pcm_16000…`
 * - El navegador se autentica con un token de un solo uso (`token`), emitido por nuestro
 *   servidor con `POST /v1/single-use-token/realtime_scribe` (vence a los 15 min sin usar).
 * - Audio: `{ message_type: "input_audio_chunk", audio_base_64, commit, sample_rate }`, PCM 16 bits
 *   little-endian mono a 16 kHz, en pedazos de 0,1–1 s. `previous_text` solo en el primero (< 50 caracteres).
 * - Respuestas: `session_started`, `partial_transcript`, `committed_transcript` y, con
 *   `include_timestamps=true`, `committed_transcript_with_timestamps` (palabras en segundos).
 * - `commit_strategy=vad` cierra la frase sola tras `vad_silence_threshold_secs` de silencio
 *   (0,3–3 s en los SDK). Sin commit, el modelo cierra solo a los ~36 s.
 * - El servidor corta si pasan 15 s sin mensajes del cliente: acá siempre se manda audio.
 *
 * No verificado contra la API real (no hay clave en el entorno de desarrollo): si los tiempos de
 * las palabras son relativos al inicio de la conexión o al de la frase (se toleran los dos, ver
 * `absolutos`) y si `committed_transcript` llega además de la versión con tiempos (se deduplica).
 */

export const SCRIBE_TASA = 16000;
export const SCRIBE_MODELO = "scribe_v2_realtime";
export const SCRIBE_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
/** Pedazo de audio por mensaje: 100 ms (la doc pide 0,1–1 s). */
export const SCRIBE_MUESTRAS_POR_PEDAZO = SCRIBE_TASA / 10;
/** Silencio que cierra una frase. Corto: el director necesita frases cerradas para leer. */
export const SCRIBE_SILENCIO_S = 0.7;
/** Cuánto se espera la versión con tiempos de una frase antes de mandarla sin ellos. */
export const ESPERA_TIEMPOS_MS = 450;
/** `previous_text`: la doc recomienda menos de 50 caracteres. */
export const MAX_PREVIO = 50;
/** Keyterms en tiempo real: hasta 100 términos y 1000 caracteres en total. */
export const MAX_KEYTERMS = 100;
export const MAX_KEYTERMS_CARACTERES = 1000;

/* ---------------- URL ---------------- */

export type OpcionesScribe = {
  token: string;
  modelo?: string;
  /** ISO 639-1. */
  idioma?: string;
  silencioS?: number;
};

/** URL del WebSocket. `base` viene del servidor (permite apuntar a un falso en las pruebas). */
export function urlScribe(base: string, o: OpcionesScribe): string {
  const url = new URL(base);
  const q = url.searchParams;
  q.set("model_id", o.modelo ?? SCRIBE_MODELO);
  q.set("token", o.token);
  q.set("audio_format", `pcm_${SCRIBE_TASA}`);
  q.set("language_code", o.idioma ?? "es");
  q.set("commit_strategy", "vad");
  q.set("vad_silence_threshold_secs", String(o.silencioS ?? SCRIBE_SILENCIO_S));
  q.set("include_timestamps", "true");
  return url.toString();
}

/* ---------------- mensajes del cliente ---------------- */

export function mensajeAudio(audioBase64: string, previo?: string): string {
  return JSON.stringify({
    message_type: "input_audio_chunk",
    audio_base_64: audioBase64,
    commit: false,
    sample_rate: SCRIBE_TASA,
    ...(previo ? { previous_text: previo } : {}),
  });
}

/** Glosario del brief → keyterms válidos para tiempo real (sin repetidos, dentro de los topes). */
export function keytermsDe(glosario: string[]): string[] {
  const salida: string[] = [];
  let total = 0;
  const vistos = new Set<string>();
  for (const crudo of glosario) {
    const t = crudo.trim().replace(/\s+/g, " ").slice(0, 50);
    const clave = t.toLowerCase();
    if (!t || vistos.has(clave)) continue;
    if (salida.length >= MAX_KEYTERMS || total + t.length > MAX_KEYTERMS_CARACTERES) break;
    vistos.add(clave);
    salida.push(t);
    total += t.length;
  }
  return salida;
}

export function mensajeKeyterms(keyterms: string[]): string {
  return JSON.stringify({ message_type: "update_keyterms", keyterms });
}

/** Contexto para el primer pedazo: lo último que se dijo (al reconectar) o el tema de la charla. */
export function previoDe(texto: string): string {
  const t = texto.trim().replace(/\s+/g, " ");
  if (t.length <= MAX_PREVIO) return t;
  const cola = t.slice(-MAX_PREVIO);
  // Sin cortar una palabra a la mitad.
  const espacio = cola.indexOf(" ");
  return (espacio > 0 && espacio < 20 ? cola.slice(espacio + 1) : cola).trim();
}

/* ---------------- mensajes del servidor ---------------- */

const PalabraScribeSchema = z.object({
  text: z.string(),
  start: z.number().nullish(),
  end: z.number().nullish(),
  type: z.string().nullish(),
});

const CrudoSchema = z.looseObject({ message_type: z.string() });

/** Errores que cierran la conexión (doc: «Errors»). */
export const ERRORES_SCRIBE = [
  "error",
  "auth_error",
  "quota_exceeded",
  "commit_throttled",
  "unaccepted_terms",
  "rate_limited",
  "queue_overflow",
  "resource_exhausted",
  "session_time_limit_exceeded",
  "input_error",
  "invalid_request",
  "chunk_size_exceeded",
  "insufficient_audio_activity",
  "transcriber_error",
] as const;

export type PalabraScribe = { texto: string; inicioS: number; finS: number };

export type MensajeScribe =
  | { tipo: "sesion"; id: string }
  | { tipo: "parcial"; texto: string }
  | { tipo: "commit"; texto: string; palabras: PalabraScribe[] | null }
  | { tipo: "error"; codigo: string; mensaje: string }
  | { tipo: "aviso"; codigo: string; mensaje: string };

/** Valida un mensaje del socket. Lo que no se entiende devuelve null (no rompe la charla). */
export function leerMensajeScribe(crudo: unknown): MensajeScribe | null {
  let dato: unknown = crudo;
  if (typeof crudo === "string") {
    try {
      dato = JSON.parse(crudo);
    } catch {
      return null;
    }
  }
  const base = CrudoSchema.safeParse(dato);
  if (!base.success) return null;
  const m = base.data as Record<string, unknown> & { message_type: string };
  const texto = typeof m.text === "string" ? m.text : "";
  switch (m.message_type) {
    case "session_started":
      return { tipo: "sesion", id: typeof m.session_id === "string" ? m.session_id : "" };
    case "partial_transcript":
      return { tipo: "parcial", texto };
    case "committed_transcript":
      return { tipo: "commit", texto, palabras: null };
    case "committed_transcript_with_timestamps": {
      const palabras = z.array(PalabraScribeSchema).nullish().safeParse(m.words);
      const lista = palabras.success && palabras.data ? palabras.data : null;
      return {
        tipo: "commit",
        texto,
        palabras: lista
          ? lista
              .filter((p) => (p.type ?? "word") === "word" && p.text.trim() && p.start != null && p.end != null)
              .map((p) => ({ texto: p.text.trim(), inicioS: p.start!, finS: p.end! }))
          : null,
      };
    }
    case "warning":
      return { tipo: "aviso", codigo: "warning", mensaje: String(m.warning ?? "") };
    case "keyterms_update_rejected":
      return { tipo: "aviso", codigo: m.message_type, mensaje: String(m.detail ?? m.reason ?? "") };
    default:
      if ((ERRORES_SCRIBE as readonly string[]).includes(m.message_type)) {
        return { tipo: "error", codigo: m.message_type, mensaje: String(m.error ?? m.message_type) };
      }
      return { tipo: "aviso", codigo: m.message_type, mensaje: "" };
  }
}

/* ---------------- errores y reconexión ---------------- */

/**
 * Qué hacer con un error del socket:
 * - definitivo: no se arregla reintentando (clave, cuota, términos): pasa al siguiente motor.
 * - sin-extras: el pedido no le gustó; se reconecta una vez sin keyterms ni contexto.
 * - reconectar: se reconecta con token nuevo y espera creciente.
 * - ignorar: sigue la misma conexión.
 */
export type ReaccionError = "definitivo" | "sin-extras" | "reconectar" | "ignorar";

export function reaccionAError(codigo: string): ReaccionError {
  switch (codigo) {
    case "auth_error":
    case "quota_exceeded":
    case "unaccepted_terms":
      return "definitivo";
    case "invalid_request":
    case "input_error":
    case "chunk_size_exceeded":
      return "sin-extras";
    case "commit_throttled":
      return "ignorar";
    default:
      return "reconectar";
  }
}

/** Reconexiones seguidas sin una sesión que ande antes de dar a ElevenLabs por caído. */
export const MAX_RECONEXIONES = 4;

/** Espera antes del intento `n` (0, 1, 2…): 400 ms, 800, 1,6 s… hasta 6 s, con ±25 % de azar. */
export function esperaReconexion(n: number, azar: number): number {
  const base = Math.min(6000, 400 * 2 ** Math.max(0, n));
  return Math.round(base * (0.75 + 0.5 * Math.min(1, Math.max(0, azar))));
}

/** Tokens: duran 15 min sin usar; el de reserva se renueva antes por las dudas. */
export const RENOVAR_TOKEN_MS = 10 * 60_000;

/* ---------------- frases ---------------- */

export type EstadoFrases = {
  sessionId: string;
  n: number;
  /** Tiempo de charla (ms) del primer sample mandado en la conexión actual. */
  desfaseMs: number;
  /** Frase cerrada sin tiempos, esperando su versión con tiempos. */
  pendiente: { texto: string; llegadaMs: number } | null;
  /** Último segmento emitido: para no repetirlo si llega dos veces. */
  ultimo: { texto: string; finMs: number; llegadaMs: number } | null;
  parcial: string;
  /** Cuándo apareció el primer parcial de la frase en curso. */
  primerParcialMs: number | null;
  latencia: LatenciaVoz;
};

export type EventoFrases =
  | { tipo: "conectada"; desfaseMs: number }
  | { tipo: "mensaje"; m: MensajeScribe; ahoraMs: number }
  | { tipo: "tick"; ahoraMs: number };

export type SalidaFrases =
  | { tipo: "parcial"; texto: string }
  | { tipo: "final"; segmento: Segmento }
  | { tipo: "latencia"; latencia: LatenciaVoz };

export function frasesIniciales(sessionId: string): EstadoFrases {
  return {
    sessionId,
    n: 0,
    desfaseMs: 0,
    pendiente: null,
    ultimo: null,
    parcial: "",
    primerParcialMs: null,
    latencia: { parcialMs: null, finalMs: null },
  };
}

const normal = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Duración estimada de una frase sin tiempos: ~2,6 palabras por segundo en una charla. */
const msPorPalabra = 380;

/**
 * Pasa los tiempos de Scribe (segundos) a tiempo de charla. La doc no aclara si son desde el
 * inicio de la conexión o de la frase: si tomados desde la conexión caen antes de la frase
 * anterior, se toman desde el final de esa frase.
 */
function absolutos(e: EstadoFrases, palabras: PalabraScribe[], ahoraMs: number): Palabra[] {
  let base = e.desfaseMs;
  const primero = base + palabras[0].inicioS * 1000;
  if (e.ultimo && primero < e.ultimo.finMs - 200) base = e.ultimo.finMs;
  return palabras.map((p) => {
    const startMs = Math.round(Math.min(ahoraMs, base + p.inicioS * 1000));
    const endMs = Math.round(Math.min(ahoraMs, Math.max(startMs, base + p.finS * 1000)));
    return { w: p.texto, startMs, endMs };
  });
}

function emitir(e: EstadoFrases, texto: string, palabras: Palabra[] | null, llegadaMs: number): { estado: EstadoFrases; salidas: SalidaFrases[] } {
  const n = e.n + 1;
  const cantidad = texto.split(/\s+/).filter(Boolean).length;
  const desdeUltimo = e.ultimo?.finMs ?? 0;
  const startMs = palabras?.length ? palabras[0].startMs : Math.max(desdeUltimo, llegadaMs - cantidad * msPorPalabra - 300);
  const endMs = palabras?.length ? palabras[palabras.length - 1].endMs : Math.max(startMs, llegadaMs - 300);
  const segmento: Segmento = {
    id: `el-s${n}`,
    sessionId: e.sessionId,
    startMs: Math.round(startMs),
    endMs: Math.round(endMs),
    text: texto,
    ...(palabras?.length ? { words: palabras } : {}),
    final: true,
  };
  const latencia: LatenciaVoz = {
    parcialMs: palabras?.length && e.primerParcialMs != null ? Math.max(0, e.primerParcialMs - palabras[0].startMs) : e.latencia.parcialMs,
    finalMs: palabras?.length ? Math.max(0, llegadaMs - endMs) : e.latencia.finalMs,
  };
  const salidas: SalidaFrases[] = [{ tipo: "final", segmento }, { tipo: "parcial", texto: "" }];
  if (latencia.parcialMs !== e.latencia.parcialMs || latencia.finalMs !== e.latencia.finalMs) salidas.push({ tipo: "latencia", latencia });
  return {
    estado: { ...e, n, pendiente: null, parcial: "", primerParcialMs: null, ultimo: { texto, finMs: segmento.endMs, llegadaMs }, latencia },
    salidas,
  };
}

/** Manda la frase pendiente sin tiempos si su versión con tiempos no llegó a tiempo. */
function vaciar(e: EstadoFrases, ahoraMs: number, forzar = false): { estado: EstadoFrases; salidas: SalidaFrases[] } {
  if (!e.pendiente || (!forzar && ahoraMs - e.pendiente.llegadaMs < ESPERA_TIEMPOS_MS)) return { estado: e, salidas: [] };
  return emitir(e, e.pendiente.texto, null, e.pendiente.llegadaMs);
}

const repetida = (e: EstadoFrases, texto: string, ahoraMs: number) =>
  e.ultimo != null && normal(e.ultimo.texto) === normal(texto) && ahoraMs - e.ultimo.llegadaMs < 5000;

/**
 * Mensajes de Scribe → parciales, frases cerradas (con palabras y tiempos de charla) y latencias.
 * Puro: el tiempo llega como `ahoraMs` (tiempo de charla) y el adaptador ejecuta las salidas.
 */
export function reducirFrases(e: EstadoFrases, ev: EventoFrases): { estado: EstadoFrases; salidas: SalidaFrases[] } {
  switch (ev.tipo) {
    case "conectada": {
      // Lo pendiente de la conexión anterior sale ya: sus tiempos no se van a poder completar.
      const r = vaciar(e, 0, true);
      return { estado: { ...r.estado, desfaseMs: ev.desfaseMs, parcial: "", primerParcialMs: null }, salidas: r.salidas };
    }
    case "tick":
      return vaciar(e, ev.ahoraMs);
    case "mensaje": {
      const m = ev.m;
      if (m.tipo === "parcial") {
        const texto = m.texto.trim();
        if (texto === e.parcial) return { estado: e, salidas: [] };
        const primerParcialMs = texto && e.primerParcialMs == null ? ev.ahoraMs : texto ? e.primerParcialMs : null;
        return { estado: { ...e, parcial: texto, primerParcialMs }, salidas: [{ tipo: "parcial", texto }] };
      }
      if (m.tipo !== "commit") return { estado: e, salidas: [] };
      const texto = m.texto.trim();
      if (!texto || esAlucinacion(texto)) {
        const limpio = { ...e, parcial: "", primerParcialMs: null };
        return { estado: limpio, salidas: e.parcial ? [{ tipo: "parcial", texto: "" }] : [] };
      }
      if (m.palabras?.length) {
        // La versión con tiempos reemplaza a la pendiente (mismo texto) o llega sola.
        const previa = e.pendiente && normal(e.pendiente.texto) !== normal(texto) ? vaciar(e, ev.ahoraMs, true) : { estado: { ...e, pendiente: null }, salidas: [] };
        if (!e.pendiente && repetida(previa.estado, texto, ev.ahoraMs)) return { estado: previa.estado, salidas: previa.salidas };
        const r = emitir(previa.estado, texto, absolutos(previa.estado, m.palabras, ev.ahoraMs), ev.ahoraMs);
        return { estado: r.estado, salidas: [...previa.salidas, ...r.salidas] };
      }
      // Sin tiempos: si ya salió con tiempos, es la misma frase; si no, se espera un momento.
      if (repetida(e, texto, ev.ahoraMs)) return { estado: e, salidas: [] };
      const previa = vaciar(e, ev.ahoraMs, true);
      return { estado: { ...previa.estado, pendiente: { texto, llegadaMs: ev.ahoraMs } }, salidas: previa.salidas };
    }
  }
}
