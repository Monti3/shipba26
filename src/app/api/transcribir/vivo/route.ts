import { segmentosDesdeJson } from "@/lib/importar";

/**
 * Transcripción en vivo por tramos: el estudio manda unos segundos de voz (WAV mono 16 kHz)
 * y recibe sus frases. Es el camino de los celulares y de los navegadores sin reconocimiento
 * de voz (ver src/core/dominio/escucha.ts), y el respaldo cuando el del navegador falla.
 *
 * Aparte de /api/transcribir (archivos grandes, pocos pedidos): acá los tramos son chicos
 * y frecuentes, así que la guardia le da otro límite (src/server/guardia.ts).
 */
const MAX_TRAMO_BYTES = 640 * 1024; // 20 s de WAV a 16 kHz
const ESPERA_MS = 20000;

export async function POST(req: Request) {
  const form = await req.formData();
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return Response.json({ error: "Falta el tramo de audio." }, { status: 400 });
  }
  if (audio.size > MAX_TRAMO_BYTES) {
    return Response.json({ error: "El tramo de audio es demasiado largo." }, { status: 413 });
  }
  // Lo último que se dijo: le da continuidad a Whisper (nombres, términos, puntuación).
  const previo = String(form.get("previo") ?? "").slice(-400);
  const t0 = Date.now();
  try {
    let crudo: unknown;
    let motor: string;
    if (process.env.OPENAI_API_KEY) {
      motor = "openai";
      crudo = await conOpenAI(audio, previo);
    } else if (process.env.ELEVENLABS_API_KEY) {
      motor = "elevenlabs";
      crudo = await conElevenLabs(audio);
    } else {
      return Response.json(
        { error: "El servidor no tiene clave de transcripción (OPENAI_API_KEY o ELEVENLABS_API_KEY).", codigo: "sin_clave" },
        { status: 503 },
      );
    }
    return Response.json({ motor, ms: Date.now() - t0, segmentos: segmentosDesdeJson(crudo, "vivo") });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}

async function conOpenAI(audio: File, previo: string) {
  const cuerpo = new FormData();
  cuerpo.append("file", audio, "tramo.wav");
  cuerpo.append("model", process.env.OPENAI_STT_MODEL || "whisper-1");
  cuerpo.append("language", "es");
  cuerpo.append("response_format", "verbose_json");
  cuerpo.append("timestamp_granularities[]", "segment");
  cuerpo.append("temperature", "0");
  if (previo) cuerpo.append("prompt", previo);
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: cuerpo,
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function conElevenLabs(audio: File) {
  const cuerpo = new FormData();
  cuerpo.append("file", audio, "tramo.wav");
  cuerpo.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v1");
  cuerpo.append("language_code", "spa");
  cuerpo.append("timestamps_granularity", "word");
  cuerpo.append("tag_audio_events", "false");
  cuerpo.append("diarize", "false");
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
    body: cuerpo,
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export const maxDuration = 30;
