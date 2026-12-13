import type { Segmento } from "./segmento";

/**
 * Transcripción por pedido a /api/transcribir (audio cargado o tramos del micrófono).
 * La usan el estudio (Prototipo) y el ensayo V2: el mismo código, sin copiar.
 */
export type Motor = "whisper-local" | "elevenlabs" | "openai";

/**
 * «ElevenLabs en vivo» (Scribe v2 Realtime) es solo para el micrófono por WebSocket: si se
 * transcribe un archivo o un tramo con ese motor elegido, va por Scribe v2 por pedido.
 */
export const motorDeArchivo = (m: Motor | "elevenlabs-vivo"): Motor => (m === "elevenlabs-vivo" ? "elevenlabs" : m);

/** En la web (Vercel) el cuerpo de una función tiene un límite de ~4,5 MB. */
const LIMITE_WEB_MB = 4.3;

export function esLocal() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

/** Manda un archivo (o un tramo) a /api/transcribir y devuelve sus segmentos. */
export async function pedirTranscripcion(audio: Blob, nombre: string, motor: Motor, signal?: AbortSignal): Promise<Segmento[]> {
  const fd = new FormData();
  fd.append("audio", audio, nombre);
  fd.append("motor", motor);
  const res = await fetch("/api/transcribir", { method: "POST", body: fd, signal });
  const texto = await res.text();
  let datos: { error?: string; segmentos?: Segmento[] };
  try {
    datos = JSON.parse(texto);
  } catch {
    if (res.status === 413) {
      throw new Error(`el archivo es demasiado grande para la web (máx. ~${LIMITE_WEB_MB} MB por pedido).`);
    }
    throw new Error(`el servidor respondió ${res.status}: ${texto.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(datos.error ?? `error ${res.status}`);
  return datos.segmentos ?? [];
}

/** Corre fn sobre los items con a lo sumo `limite` en paralelo, conservando el orden. */
export async function enParalelo<T, R>(items: T[], limite: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      salida[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
  return salida;
}

export function desplazar(seg: Segmento, ms: number): Segmento {
  if (!ms) return seg;
  return {
    ...seg,
    startMs: seg.startMs + ms,
    endMs: seg.endMs + ms,
    words: seg.words?.map((w) => ({ ...w, startMs: w.startMs + ms, endMs: w.endMs + ms })),
  };
}

export function formatoDuracion(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
