import { describe, expect, it } from "vitest";
import { segmentosDesdeJson } from "@/lib/importar";
import { agruparEnSegmentos, palabrasDe, SegmentoSchema, type Palabra, type Segmento } from "@/lib/segmento";

const palabra = (w: string, startMs: number, endMs = startMs + 200): Palabra => ({ w, startMs, endMs });
/** Palabras seguidas, una cada 300 ms (sin pausas). */
const corridas = (texto: string, desde = 0) => texto.split(" ").map((w, i) => palabra(w, desde + i * 300));

describe("palabrasDe", () => {
  const base: Segmento = { id: "a", sessionId: "s", startMs: 1000, endMs: 2000, text: "uno dos  tres cuatro", final: true };

  it("usa las palabras con tiempos si el segmento las trae", () => {
    const words = [palabra("uno", 1000)];
    expect(palabrasDe({ ...base, words })).toBe(words);
  });

  it("sin palabras, reparte el texto parejo en la duración del segmento", () => {
    const r = palabrasDe(base);
    expect(r.map((p) => p.w)).toEqual(["uno", "dos", "tres", "cuatro"]);
    expect(r[0]).toMatchObject({ startMs: 1000, endMs: 1250 });
    expect(r[3]).toMatchObject({ startMs: 1750, endMs: 2000 });
  });

  it("no divide por cero si el segmento dura 0 ms ni rompe con texto vacío", () => {
    expect(palabrasDe({ ...base, endMs: 1000, text: "hola" })[0].endMs).toBeGreaterThan(1000);
    expect(palabrasDe({ ...base, text: "   " })).toEqual([]);
    expect(palabrasDe({ ...base, words: [] }).length).toBe(4);
  });
});

describe("agruparEnSegmentos", () => {
  it("corta en puntuación final y pega la puntuación suelta a la palabra", () => {
    const r = agruparEnSegmentos(corridas("Hola a todos . ¿Empezamos ya? Sí"), "s1");
    expect(r.map((s) => s.text)).toEqual(["Hola a todos.", "¿Empezamos ya?", "Sí"]);
    expect(r.map((s) => s.id)).toEqual(["seg-1", "seg-2", "seg-3"]);
    expect(r.every((s) => s.final && s.sessionId === "s1")).toBe(true);
  });

  it("corta en una pausa larga aunque no haya puntuación", () => {
    const r = agruparEnSegmentos([palabra("antes", 0), palabra("de", 300), palabra("después", 2000)], "s");
    expect(r.map((s) => s.text)).toEqual(["antes de", "después"]);
    expect(r[0]).toMatchObject({ startMs: 0, endMs: 500 });
    expect(r[1].startMs).toBe(2000);
  });

  it("respeta la pausa y el máximo de palabras configurables", () => {
    const sinPausa = agruparEnSegmentos([palabra("a", 0), palabra("b", 2000)], "s", { pausaMs: 5000 });
    expect(sinPausa).toHaveLength(1);
    const largos = agruparEnSegmentos(corridas("uno dos tres cuatro cinco seis siete"), "s", { maxPalabras: 3 });
    expect(largos.map((s) => s.words?.length)).toEqual([3, 3, 1]);
  });

  it("parte frases eternas a las 28 palabras por defecto", () => {
    const r = agruparEnSegmentos(corridas(Array.from({ length: 60 }, (_, i) => `p${i}`).join(" ")), "s");
    expect(r.map((s) => s.words?.length)).toEqual([28, 28, 4]);
  });

  it("reconoce cierres con comillas y puntos suspensivos", () => {
    const r = agruparEnSegmentos(corridas("dijo «basta.» y siguió… fin"), "s");
    expect(r.map((s) => s.text)).toEqual(["dijo «basta.»", "y siguió…", "fin"]);
  });

  it("sin palabras no devuelve segmentos, y todo lo que devuelve cumple el contrato", () => {
    expect(agruparEnSegmentos([], "s")).toEqual([]);
    for (const s of agruparEnSegmentos(corridas("Una frase. Otra frase."), "s")) {
      expect(() => SegmentoSchema.parse(s)).not.toThrow();
    }
  });
});

describe("segmentosDesdeJson", () => {
  it("lee el formato propio y valida cada segmento", () => {
    const seg = { id: "x", sessionId: "s", startMs: 0, endMs: 10, text: "hola", final: true };
    expect(segmentosDesdeJson({ segmentos: [seg] })).toEqual([seg]);
    expect(() => segmentosDesdeJson({ segmentos: [{ id: "x" }] })).toThrow();
  });

  it("agrupa las palabras de ElevenLabs y descarta los espacios", () => {
    const r = segmentosDesdeJson({
      words: [
        { text: "Hola", start: 0, end: 0.3, type: "word" },
        { text: " ", start: 0.3, end: 0.4, type: "spacing" },
        { text: "mundo.", start: 0.4, end: 0.8, type: "word" },
      ],
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ text: "Hola mundo.", startMs: 0, endMs: 800 });
  });

  it("lee Whisper (segundos a ms) y whisper.cpp", () => {
    const w = segmentosDesdeJson({ segments: [{ start: 1.5, end: 2.25, text: " hola " }, { start: 3, end: 4, text: "  " }] });
    expect(w).toEqual([{ id: "seg-1", sessionId: "grabado", startMs: 1500, endMs: 2250, text: "hola", words: undefined, final: true }]);
    const cpp = segmentosDesdeJson({ transcription: [{ offsets: { from: 0, to: 900 }, text: " hola" }] });
    expect(cpp[0]).toMatchObject({ startMs: 0, endMs: 900, text: "hola" });
  });

  it("falla con un mensaje claro ante algo desconocido", () => {
    expect(() => segmentosDesdeJson(null)).toThrow("JSON vacío");
    expect(() => segmentosDesdeJson({ otra: 1 })).toThrow("Formato de transcripción desconocido");
  });
});
