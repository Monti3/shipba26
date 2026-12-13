import { z } from "zod";

/** Entrada de /api/transcribir (formulario): motor permitido y audio dentro de tamaño y tipo. */

export const MOTORES = ["whisper-local", "elevenlabs", "openai"] as const;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

const EsquemaTranscripcion = z.object({
  motor: z.enum(MOTORES, { error: `motor inválido (opciones: ${MOTORES.join(", ")})` }),
  nombre: z.string().max(200, "el nombre del archivo es demasiado largo"),
  tipo: z
    .string()
    .refine((t) => t === "" || /^(audio|video)\//.test(t) || t === "application/octet-stream", "el archivo no es de audio"),
  bytes: z
    .number()
    .min(1, "el audio está vacío")
    .max(MAX_AUDIO_BYTES, `el audio pasa de ${Math.round(MAX_AUDIO_BYTES / 1024 / 1024)} MB`),
});

/**
 * Devuelve una respuesta de error si la entrada no sirve, o null si puede seguir.
 * Whisper local ejecuta un programa de la máquina: en Vercel no existe, así que ahí se rechaza.
 */
export function revisarTranscripcion(audio: File, motor: string): Response | null {
  const r = EsquemaTranscripcion.safeParse({ motor, nombre: audio.name, tipo: audio.type, bytes: audio.size });
  if (!r.success) {
    return Response.json({ error: r.error.issues.map((i) => i.message).join("; ") }, { status: 400 });
  }
  if (r.data.motor === "whisper-local" && process.env.VERCEL) {
    return Response.json(
      { error: "Whisper local solo anda en tu compu. Acá elegí ElevenLabs u OpenAI, o cargá el JSON ya transcripto." },
      { status: 400 },
    );
  }
  return null;
}
