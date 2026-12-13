import { describe, expect, it } from "vitest";
import { segmentosDesdeJson } from "@/lib/importar";

describe("importar JSON", () => {
  it("acepta resúmenes por segmento (start_seconds, title, summary) y los corre a 0", () => {
    const segs = segmentosDesdeJson({
      segments: [
        { id: "s1", start_seconds: 72, end_seconds: 102, title: "De la placa al microchip", summary: "Las placas incorporan chips." },
        { id: "s2", start_seconds: 102, end_seconds: 137, title: "Interior del chip", summary: "Se llega al silicio" },
      ],
    });
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ startMs: 0, endMs: 30000, text: "De la placa al microchip. Las placas incorporan chips." });
    expect(segs[1]).toMatchObject({ startMs: 30000, endMs: 65000, text: "Interior del chip. Se llega al silicio." });
  });

  it("sigue leyendo Whisper sin correr el tiempo", () => {
    const segs = segmentosDesdeJson({ segments: [{ start: 0.5, end: 2, text: " hola " }] });
    expect(segs[0]).toMatchObject({ startMs: 500, endMs: 2000, text: "hola" });
  });
});
