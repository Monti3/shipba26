import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Segmento } from "@/lib/segmento";
import { reconocimientoDisponible, Subtitulador } from "@/lib/vivo";

/** Reconocimiento de voz de mentira: el test le dicta resultados como haría Chrome. */
class RecFalso {
  static ultimo: RecFalso;
  lang = "";
  continuous = false;
  interimResults = false;
  arranques = 0;
  paradas = 0;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    RecFalso.ultimo = this;
  }
  start() {
    this.arranques++;
  }
  stop() {
    this.paradas++;
  }
  /** Simula un evento con la lista completa de resultados hasta ahora. */
  dictar(resultados: { texto: string; final?: boolean }[], resultIndex = 0) {
    this.onresult?.({
      resultIndex,
      results: resultados.map((r) => Object.assign([{ transcript: r.texto }], { isFinal: Boolean(r.final) })),
    });
  }
}

const palabras = (n: number, desde = 1) => Array.from({ length: n }, (_, i) => `p${desde + i}`).join(" ");

describe("Subtitulador: troceo de frases", () => {
  let ahora = 0;
  let finales: Segmento[];
  let parciales: string[];
  let errores: string[];
  let sub: Subtitulador;

  beforeEach(() => {
    ahora = 0;
    finales = [];
    parciales = [];
    errores = [];
    vi.stubGlobal("window", { webkitSpeechRecognition: RecFalso });
    vi.spyOn(performance, "now").mockImplementation(() => ahora);
    sub = new Subtitulador("sesion-1", {
      alParcial: (t) => parciales.push(t),
      alFinal: (s) => finales.push(s),
      alError: (m) => errores.push(m),
    });
    sub.iniciar(0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("configura el reconocimiento en español rioplatense, continuo y con parciales", () => {
    expect(reconocimientoDisponible()).toBe(true);
    expect(RecFalso.ultimo).toMatchObject({ lang: "es-AR", continuous: true, interimResults: true, arranques: 1 });
  });

  it("un parcial corto no manda nada al motor: solo se muestra", () => {
    ahora = 2000;
    RecFalso.ultimo.dictar([{ texto: " hola a   todos " }]);
    expect(finales).toEqual([]);
    expect(parciales.at(-1)).toBe("hola a todos");
  });

  it("a las 12 palabras nuevas compromete todo menos las últimas 4, sin cerrar la frase", () => {
    ahora = 6000;
    RecFalso.ultimo.dictar([{ texto: palabras(11) }]);
    expect(finales).toHaveLength(0);
    RecFalso.ultimo.dictar([{ texto: palabras(14) }]);
    expect(finales).toHaveLength(1);
    expect(finales[0].text).toBe(palabras(10)); // sin punto: la frase sigue
    expect(finales[0]).toMatchObject({ id: "vivo-1", sessionId: "sesion-1", final: true });
    expect(parciales.at(-1)).toBe("p11 p12 p13 p14");
  });

  it("no repite lo ya comprometido y cierra con punto cuando llega el final", () => {
    ahora = 6000;
    RecFalso.ultimo.dictar([{ texto: palabras(14) }]);
    ahora = 8000;
    RecFalso.ultimo.dictar([{ texto: palabras(16), final: true }]);
    expect(finales.map((f) => f.text)).toEqual([palabras(10), `${palabras(6, 11)}.`]);
    expect(parciales.at(-1)).toBe("");
    // Juntando los tramos se recupera la frase completa, una sola vez.
    expect(finales.map((f) => f.text.replace(/\.$/, "")).join(" ")).toBe(palabras(16));
  });

  it("sigue comprometiendo de a tramos en un parcial muy largo", () => {
    ahora = 5000;
    RecFalso.ultimo.dictar([{ texto: palabras(14) }]);
    ahora = 10000;
    RecFalso.ultimo.dictar([{ texto: palabras(21) }]); // 11 nuevas: todavía no
    expect(finales).toHaveLength(1);
    RecFalso.ultimo.dictar([{ texto: palabras(22) }]); // 12 nuevas: corta
    expect(finales[1].text).toBe(palabras(8, 11));
  });

  it("respeta la puntuación que ya trae un final", () => {
    ahora = 1500;
    RecFalso.ultimo.dictar([{ texto: "¿arrancamos?", final: true }]);
    RecFalso.ultimo.dictar([{ texto: "¿arrancamos?", final: true }, { texto: "dale", final: true }], 1);
    expect(finales.map((f) => f.text)).toEqual(["¿arrancamos?", "dale."]);
  });

  it("los tiempos avanzan, no se pisan y nunca son negativos", () => {
    ahora = 1000;
    RecFalso.ultimo.dictar([{ texto: "uno dos tres", final: true }]);
    ahora = 1200;
    RecFalso.ultimo.dictar([{ texto: "uno dos tres", final: true }, { texto: palabras(20), final: true }], 1);
    expect(finales[0]).toMatchObject({ startMs: 0, endMs: 1000 });
    expect(finales[1]).toMatchObject({ startMs: 1000, endMs: 1200 });
    for (const f of finales) expect(f.endMs).toBeGreaterThanOrEqual(f.startMs);
  });

  it("un final vacío no emite nada", () => {
    RecFalso.ultimo.dictar([{ texto: "   ", final: true }]);
    expect(finales).toEqual([]);
  });

  it("si Chrome corta por silencio, se relanza y vuelve a contar desde cero", () => {
    ahora = 3000;
    RecFalso.ultimo.dictar([{ texto: palabras(14) }]);
    RecFalso.ultimo.onend?.();
    expect(RecFalso.ultimo.arranques).toBe(2);
    ahora = 6000;
    RecFalso.ultimo.dictar([{ texto: "otra frase", final: true }]);
    expect(finales.at(-1)?.text).toBe("otra frase.");
  });

  it("ignora el silencio, avisa los errores reales y no insiste si no hay permiso", () => {
    RecFalso.ultimo.onerror?.({ error: "no-speech" });
    RecFalso.ultimo.onerror?.({ error: "aborted" });
    expect(errores).toEqual([]);
    RecFalso.ultimo.onerror?.({ error: "not-allowed" });
    expect(errores).toEqual(["Reconocimiento de voz: not-allowed"]);
    RecFalso.ultimo.onend?.();
    expect(RecFalso.ultimo.arranques).toBe(1);
    expect(sub.tiempo()).toBe(0);
  });

  it("al detener, para el reconocimiento, limpia el parcial y no se relanza", () => {
    const rec = RecFalso.ultimo;
    sub.detener();
    rec.onend?.();
    expect(rec).toMatchObject({ paradas: 1, arranques: 1 });
    expect(parciales.at(-1)).toBe("");
  });
});

describe("Subtitulador sin reconocimiento de voz", () => {
  it("avisa en vez de romper", () => {
    vi.stubGlobal("window", {});
    const errores: string[] = [];
    new Subtitulador("s", { alParcial: () => {}, alFinal: () => {}, alError: (m) => errores.push(m) }).iniciar(0);
    expect(reconocimientoDisponible()).toBe(false);
    expect(errores[0]).toMatch(/Chrome/);
    vi.unstubAllGlobals();
  });
});
