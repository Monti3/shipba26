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

  // Whisper (local o API) y resúmenes por segmento ({ segments: [{ start_seconds, end_seconds, title, summary }] })
  if (Array.isArray(d.segments)) {
    const palabrasSueltas = Array.isArray(d.words)
      ? (d.words as { word: string; start: number; end: number }[])
      : [];
    type SegCrudo = {
      start?: number;
      end?: number;
      start_seconds?: number;
      end_seconds?: number;
      text?: string;
      title?: string;
      summary?: string;
      words?: { word: string; start: number; end: number }[];
    };
    const textoDe = (s: SegCrudo) =>
      (s.text ?? [s.title, s.summary].filter((x) => x?.trim()).map((x) => x!.trim().replace(/[.:;]?$/, ".")).join(" ")).trim();
    const crudos = (d.segments as SegCrudo[])
      .map((s) => ({ s, ini: s.start ?? s.start_seconds ?? 0, fin: s.end ?? s.end_seconds ?? 0, texto: textoDe(s) }))
      .filter((x) => x.texto);
    // Un recorte de un video largo (empieza en 1:12) se corre a 0 para no esperar en silencio.
    const corrimiento = crudos.length && crudos[0].ini > 3 ? crudos[0].ini : 0;
    return crudos.map(({ s, ini, fin, texto }, i) => {
      const fuente = s.words ?? palabrasSueltas.filter((w) => w.start >= ini - 0.01 && w.end <= fin + 0.01);
      const words = fuente
        .map((w) => ({
          w: w.word.trim(),
          startMs: Math.round((w.start - corrimiento) * 1000),
          endMs: Math.round((w.end - corrimiento) * 1000),
        }))
        .filter((w) => w.w);
      return {
        id: `seg-${i + 1}`,
        sessionId,
        startMs: Math.round((ini - corrimiento) * 1000),
        endMs: Math.round((Math.max(fin, ini) - corrimiento) * 1000),
        text: texto,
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
