import { agruparEnSegmentos, SegmentoSchema, type Palabra, type Segmento } from "./segmento";

/**
 * Convierte la salida de distintos transcriptores a segmentos (forma LG-26):
 * - el formato propio ({ segmentos: [...] })
 * - Whisper local (openai-whisper CLI, --output_format json) y Whisper API (verbose_json)
 * - ElevenLabs Speech-to-Text ({ words: [{ text, start, end, type }] })
 * - whisper.cpp (-oj: { transcription: [{ offsets: { from, to }, text }] })
 */
export function segmentosDesdeJson(datos: unknown, sessionId = "grabado"): Segmento[] {
  const d = datos as Record<string, unknown>;
  if (!d || typeof d !== "object") throw new Error("JSON vacío");

  // Propio
  if (Array.isArray(d.segmentos)) {
    return d.segmentos.map((s) => SegmentoSchema.parse(s));
  }

  // ElevenLabs: palabras sueltas con tipo
  if (Array.isArray(d.words) && !Array.isArray(d.segments)) {
    const palabras: Palabra[] = (d.words as { text?: string; word?: string; start: number; end: number; type?: string }[])
      .filter((w) => (w.type ?? "word") === "word")
      .map((w) => ({ w: (w.text ?? w.word ?? "").trim(), startMs: Math.round(w.start * 1000), endMs: Math.round(w.end * 1000) }))
      .filter((w) => w.w);
    return agruparEnSegmentos(palabras, sessionId);
  }

  // Whisper (local o API)
  if (Array.isArray(d.segments)) {
    const palabrasSueltas = Array.isArray(d.words)
      ? (d.words as { word: string; start: number; end: number }[])
      : [];
    return (d.segments as { start: number; end: number; text: string; words?: { word: string; start: number; end: number }[] }[])
      .filter((s) => s.text?.trim())
      .map((s, i) => {
        const fuente = s.words ?? palabrasSueltas.filter((w) => w.start >= s.start - 0.01 && w.end <= s.end + 0.01);
        const words = fuente
          .map((w) => ({ w: w.word.trim(), startMs: Math.round(w.start * 1000), endMs: Math.round(w.end * 1000) }))
          .filter((w) => w.w);
        return {
          id: `seg-${i + 1}`,
          sessionId,
          startMs: Math.round(s.start * 1000),
          endMs: Math.round(s.end * 1000),
          text: s.text.trim(),
          words: words.length ? words : undefined,
          final: true,
        };
      });
  }

  // whisper.cpp
  if (Array.isArray(d.transcription)) {
    return (d.transcription as { offsets: { from: number; to: number }; text: string }[])
      .filter((s) => s.text?.trim())
      .map((s, i) => ({
        id: `seg-${i + 1}`,
        sessionId,
        startMs: s.offsets.from,
        endMs: s.offsets.to,
        text: s.text.trim(),
        final: true,
      }));
  }

  throw new Error("Formato de transcripción desconocido");
}
