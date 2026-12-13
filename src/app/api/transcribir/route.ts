import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { segmentosDesdeJson } from "@/lib/importar";
import { revisarTranscripcion } from "@/server/transcripcion";

/**
 * Transcribe un audio grabado y lo devuelve como segmentos con tiempos (LG-26).
 * Motores (campo «motor» del formulario):
 * - whisper-local: el CLI de Whisper instalado en la compu donde corre `npm run dev`
 *   (openai-whisper: `pip install -U openai-whisper`, necesita ffmpeg).
 * - elevenlabs: ElevenLabs Speech-to-Text (ELEVENLABS_API_KEY).
 * - openai: Whisper por API (OPENAI_API_KEY).
 *
 * En Vercel el cuerpo de una función tiene un límite de ~4,5 MB y no hay Whisper local:
 * para la demo conviene transcribir local y cargar el JSON.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const audio = form.get("audio");
  const motor = String(form.get("motor") ?? "whisper-local");
  if (!(audio instanceof File)) {
    return Response.json({ error: "Falta el archivo «audio»" }, { status: 400 });
  }
  const invalida = revisarTranscripcion(audio, motor);
  if (invalida) return invalida;
  const t0 = Date.now();
  try {
    let crudo: unknown;
    if (motor === "elevenlabs") crudo = await conElevenLabs(audio);
    else if (motor === "openai") crudo = await conOpenAI(audio);
    else crudo = await conWhisperLocal(audio);
    return Response.json({
      fuente: `${motor}:${audio.name}`,
      ms: Date.now() - t0,
      segmentos: segmentosDesdeJson(crudo),
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}

async function conElevenLabs(audio: File) {
  const clave = process.env.ELEVENLABS_API_KEY;
  if (!clave) throw new Error("Falta ELEVENLABS_API_KEY (en tu compu: .env.local; en Vercel: Environment Variables del entorno de este deploy, y redeploy)");
  const cuerpo = new FormData();
  cuerpo.append("file", audio, audio.name || "audio");
  cuerpo.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v1");
  cuerpo.append("language_code", "spa");
  cuerpo.append("timestamps_granularity", "word");
  cuerpo.append("tag_audio_events", "false");
  cuerpo.append("diarize", "false");
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": clave },
    body: cuerpo,
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);
  return res.json();
}

async function conOpenAI(audio: File) {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave) throw new Error("Falta OPENAI_API_KEY (en tu compu: .env.local; en Vercel: Environment Variables del entorno de este deploy, y redeploy)");
  const cuerpo = new FormData();
  cuerpo.append("file", audio, audio.name || "audio.mp3");
  cuerpo.append("model", "whisper-1");
  cuerpo.append("language", "es");
  cuerpo.append("response_format", "verbose_json");
  cuerpo.append("timestamp_granularities[]", "segment");
  cuerpo.append("timestamp_granularities[]", "word");
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}` },
    body: cuerpo,
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  return res.json();
}

async function conWhisperLocal(audio: File) {
  const dir = await mkdtemp(join(tmpdir(), "lg-whisper-"));
  try {
    const nombre = (audio.name || "audio.mp3").replace(/[^\w.-]/g, "_");
    const ruta = join(dir, nombre);
    await writeFile(ruta, Buffer.from(await audio.arrayBuffer()));
    const comando = process.env.WHISPER_CMD || "whisper";
    const args = [
      ruta,
      "--model", process.env.WHISPER_MODEL || "small",
      "--language", "es",
      "--word_timestamps", "True",
      "--output_format", "json",
      "--output_dir", dir,
      "--verbose", "False",
    ];
    await new Promise<void>((resolve, reject) => {
      const p = spawn(/*turbopackIgnore: true*/ comando, args, { stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      p.stderr.on("data", (d) => (err += String(d)));
      p.on("error", (e) =>
        reject(new Error(`No pude ejecutar «${comando}» (${e.message}). Instalá Whisper o definí WHISPER_CMD.`)),
      );
      p.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`Whisper terminó con código ${code}: ${err.slice(-600)}`)),
      );
    });
    const json = (await readdir(dir)).find((f) => f.endsWith(".json"));
    if (!json) throw new Error("Whisper no generó el JSON");
    return JSON.parse(await readFile(join(dir, json), "utf8"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Vercel: la slide rica se escribe en streaming y puede tardar. */
export const maxDuration = 120;
