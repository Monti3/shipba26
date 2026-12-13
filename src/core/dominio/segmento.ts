import { z } from "zod";

/**
 * Segmento de transcripción (contrato v1, LG-26). Es la unidad que sale de cualquier
 * fuente de voz (navegador, Scribe, charla grabada) y entra al motor.
 * Los tiempos son milisegundos desde el inicio de la charla.
 */
export const PalabraSchema = z.object({
  w: z.string(),
  startMs: z.number(),
  endMs: z.number(),
});
export type Palabra = z.infer<typeof PalabraSchema>;

export const SegmentoSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  text: z.string(),
  words: z.array(PalabraSchema).optional(),
  final: z.boolean(),
});
export type Segmento = z.infer<typeof SegmentoSchema>;

export const TranscripcionSchema = z.object({
  fuente: z.string().optional(),
  segmentos: z.array(SegmentoSchema),
});
export type Transcripcion = z.infer<typeof TranscripcionSchema>;

/** Palabras con tiempos; si el segmento no las trae, se reparten parejas en su duración. */
export function palabrasDe(seg: Segmento): Palabra[] {
  if (seg.words && seg.words.length > 0) return seg.words;
  const partes = seg.text.split(/\s+/).filter(Boolean);
  const dur = Math.max(1, seg.endMs - seg.startMs);
  return partes.map((w, i) => ({
    w,
    startMs: seg.startMs + (dur * i) / partes.length,
    endMs: seg.startMs + (dur * (i + 1)) / partes.length,
  }));
}

/** ¿El texto termina una oración? (punto, pregunta, exclamación, puntos suspensivos). */
export function cierraFrase(texto: string): boolean {
  return /[.?!…]["»”]?$/.test(texto.trim());
}

/** Solo los segmentos finales con texto le sirven al motor. */
export function esUtil(seg: Segmento): boolean {
  return seg.final && seg.text.trim().length > 0;
}
