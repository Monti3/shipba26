import { describe, expect, it } from "vitest";
import { aPcm16, crearRemuestreador, nivelRms, pcm16ABase64 } from "./pcm";

const seno = (hz: number, tasa: number, muestras: number, desde = 0) =>
  Float32Array.from({ length: muestras }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * (desde + i)) / tasa));

/** Pasa la señal en pedazos de largos irregulares, como llegan del worklet. */
function enPedazos(r: ReturnType<typeof crearRemuestreador>, senal: Float32Array, largos: number[]) {
  const partes: Float32Array[] = [];
  let i = 0;
  let k = 0;
  while (i < senal.length) {
    const n = largos[k++ % largos.length];
    partes.push(r.procesar(senal.subarray(i, i + n)));
    i += n;
  }
  const total = partes.reduce((a, p) => a + p.length, 0);
  const salida = new Float32Array(total);
  let j = 0;
  for (const p of partes) {
    salida.set(p, j);
    j += p.length;
  }
  return salida;
}

describe("re-muestreo a 16 kHz", () => {
  it("48 kHz → 16 kHz: un tercio de las muestras y el tono se conserva", () => {
    const entrada = seno(440, 48000, 48000);
    const r = crearRemuestreador(48000);
    const salida = enPedazos(r, entrada, [128, 2048, 333]);
    expect(salida.length).toBe(16000);
    expect(r.entregadas).toBe(16000);
    const esperado = seno(440, 16000, 16000, 1 / 3);
    let maxError = 0;
    for (let i = 10; i < salida.length - 10; i++) maxError = Math.max(maxError, Math.abs(salida[i] - esperado[i]));
    // El promedio de 3 muestras atenúa apenas un tono de 440 Hz.
    expect(maxError).toBeLessThan(0.02);
  });

  it("44,1 kHz: el resultado no depende de cómo se corten los pedazos", () => {
    const entrada = seno(300, 44100, 44100);
    const a = enPedazos(crearRemuestreador(44100), entrada, [128]);
    const b = enPedazos(crearRemuestreador(44100), entrada, [2048, 77, 4096]);
    expect(a.length).toBe(16000);
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(1e-6);
  });

  it("16 kHz pasa igual; 8 kHz se interpola al doble", () => {
    const entrada = seno(200, 16000, 1600);
    expect(Array.from(crearRemuestreador(16000).procesar(entrada))).toEqual(Array.from(entrada));
    const subida = enPedazos(crearRemuestreador(8000), seno(200, 8000, 800), [100, 37]);
    expect(subida.length).toBeGreaterThanOrEqual(1598);
    expect(subida.length).toBeLessThanOrEqual(1600);
    const esperado = seno(200, 16000, subida.length);
    for (let i = 2; i < subida.length - 2; i++) expect(Math.abs(subida[i] - esperado[i])).toBeLessThan(0.02);
  });

  it("rechaza tasas inválidas", () => {
    expect(() => crearRemuestreador(0)).toThrow();
  });
});

describe("PCM 16 bits y base64", () => {
  it("convierte y recorta", () => {
    expect(Array.from(aPcm16(Float32Array.from([0, 1, -1, 2, -2, 0.5])))).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
  });

  it("base64 little-endian igual al de Node", () => {
    for (const largo of [0, 1, 2, 3, 1600]) {
      const pcm = aPcm16(seno(523, 16000, largo));
      const esperado = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64");
      expect(pcm16ABase64(pcm)).toBe(esperado);
    }
  });

  it("nivel RMS", () => {
    expect(nivelRms(new Float32Array(10))).toBe(0);
    expect(nivelRms(seno(440, 16000, 16000))).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(nivelRms(aPcm16(seno(440, 16000, 16000)))).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
});
