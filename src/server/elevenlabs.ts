import "server-only";
import { envServidor } from "@/env/servidor";

/**
 * Configuración de ElevenLabs del lado del servidor. La clave nunca sale de acá: el navegador
 * recibe tokens de un solo uso (/api/transcribir/token) para el WebSocket en vivo.
 * Docs: https://elevenlabs.io/docs/api-reference/tokens/create ·
 * https://elevenlabs.io/docs/api-reference/speech-to-text/convert
 */

export const ELEVENLABS_API_URL = "https://api.elevenlabs.io";
export const ELEVENLABS_REALTIME_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
/** Batch (archivos y tramos): Scribe v2. Configurable con ELEVENLABS_STT_MODEL. */
export const MODELO_STT_POR_DEFECTO = "scribe_v2";
export const MODELO_TIEMPO_REAL_POR_DEFECTO = "scribe_v2_realtime";

export function configElevenLabs() {
  const env = envServidor();
  const clave = env.ELEVENLABS_API_KEY ?? null;
  return {
    clave,
    api: (env.ELEVENLABS_API_URL ?? ELEVENLABS_API_URL).replace(/\/$/, ""),
    tiempoRealUrl: env.ELEVENLABS_REALTIME_URL ?? ELEVENLABS_REALTIME_URL,
    modeloStt: env.ELEVENLABS_STT_MODEL ?? MODELO_STT_POR_DEFECTO,
    modeloTiempoReal: env.ELEVENLABS_REALTIME_MODEL ?? MODELO_TIEMPO_REAL_POR_DEFECTO,
    tiempoReal: Boolean(clave) && env.LIVEGUIDE_VOZ_TIEMPO_REAL !== false,
  };
}

/** ElevenLabs Speech-to-Text (batch) con palabras y tiempos, en español. */
export async function transcribirElevenLabs(audio: Blob, nombre: string, esperaMs: number, glosario: string[] = []) {
  const c = configElevenLabs();
  if (!c.clave) {
    throw new Error("Falta ELEVENLABS_API_KEY (en tu compu: .env.local; en Vercel: Environment Variables del entorno de este deploy, y redeploy)");
  }
  const cuerpo = new FormData();
  cuerpo.append("file", audio, nombre);
  cuerpo.append("model_id", c.modeloStt);
  cuerpo.append("language_code", "spa");
  cuerpo.append("timestamps_granularity", "word");
  cuerpo.append("tag_audio_events", "false");
  cuerpo.append("diarize", "false");
  // Glosario del brief: hasta 1000 términos de 50 caracteres y 5 palabras (doc de convert).
  for (const t of glosario.slice(0, 100)) {
    const termino = t.trim().slice(0, 50);
    if (termino && termino.split(/\s+/).length <= 5) cuerpo.append("keyterms", termino);
  }
  const res = await fetch(`${c.api}/v1/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": c.clave },
    body: cuerpo,
    signal: AbortSignal.timeout(esperaMs),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}
