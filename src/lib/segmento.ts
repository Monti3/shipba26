import { z } from "zod";

/**
 * Segmento de transcripción. Misma forma que `Segment` del contrato v1 (LG-26),
 * así el intérprete de audio en vivo puede reemplazar a la reproducción grabada
 * sin tocar el director ni el lienzo.
 */
export const PalabraSchema = z.object({
  w: z.string(),
  startMs: z.number(),
  endMs: z.number(),
});

export const SegmentoSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  text: z.string(),
  words: z.array(PalabraSchema).optional(),
  final: z.boolean(),
});

export type Palabra = z.infer<typeof PalabraSchema>;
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

/**
 * Agrupa palabras sueltas (con tiempos) en segmentos tipo oración:
 * corta en puntuación final, en pausas largas o si la frase se hace muy larga.
 */
export function agruparEnSegmentos(
  palabras: Palabra[],
  sessionId: string,
  opciones: { pausaMs?: number; maxPalabras?: number } = {},
): Segmento[] {
  const pausaMs = opciones.pausaMs ?? 700;
  const maxPalabras = opciones.maxPalabras ?? 28;
  const segmentos: Segmento[] = [];
  let actual: Palabra[] = [];

  const cerrar = () => {
    if (actual.length === 0) return;
    segmentos.push({
      id: `seg-${segmentos.length + 1}`,
      sessionId,
      startMs: actual[0].startMs,
      endMs: actual[actual.length - 1].endMs,
      text: actual.map((p) => p.w).join(" ").replace(/\s+([,.;:?!])/g, "$1"),
      words: actual,
      final: true,
    });
    actual = [];
  };

  palabras.forEach((p, i) => {
    const anterior = actual[actual.length - 1];
    if (anterior && p.startMs - anterior.endMs > pausaMs) cerrar();
    actual.push(p);
    const siguiente = palabras[i + 1];
    const finDeOracion = /[.?!…]["»”]?$/.test(p.w);
    if (finDeOracion || actual.length >= maxPalabras || !siguiente) cerrar();
  });
  cerrar();
  return segmentos;
}
