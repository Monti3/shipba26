import { afterEach, describe, expect, it, vi } from "vitest";
import { ColaDeTramos, esMovil, type PedirTramo } from "@/lib/escucha";
import type { Segmento } from "@/lib/segmento";
import { Subtitulador } from "@/lib/vivo";

const tramo = () => new Float32Array(16000);
const seg = (text: string, startMs = 0, endMs = 1000): Segmento => ({ id: "seg-1", sessionId: "vivo", startMs, endMs, text, final: true });
const sinCodificar = () => new Blob();

function armar(pedir: PedirTramo) {
  const finales: Segmento[] = [];
  const fallas: string[] = [];
  const parciales: string[] = [];
  const cola = new ColaDeTramos(
    "sesion-1",
    { alParcial: (t) => parciales.push(t), alFinal: (s) => finales.push(s), alFalla: (m) => fallas.push(m) },
    pedir,
    sinCodificar,
  );
  return { cola, finales, fallas, parciales };
}

/** Espera a que la cola termine todo lo que tiene. */
const vaciar = async (cola: ColaDeTramos) => {
  for (let i = 0; i < 50 && cola.pendientes; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("voz por servidor: cola de tramos", () => {
  it("devuelve las frases con el tiempo de la charla, en orden y con punto final", async () => {
    const previos: string[] = [];
    const respuestas = [[seg("Hola a todos", 200, 900)], [seg("Hoy hablamos del corazón.", 0, 1500), seg("Late cien mil veces por día", 1600, 3000)]];
    const { cola, finales, parciales } = armar(async (_wav, previo) => {
      previos.push(previo);
      return { status: 200, datos: { segmentos: respuestas.shift() } };
    });
    cola.agregar(tramo(), 5000);
    cola.agregar(tramo(), 8000);
    await vaciar(cola);
    expect(finales.map((f) => [f.text, f.startMs, f.endMs])).toEqual([
      ["Hola a todos.", 5200, 5900],
      ["Hoy hablamos del corazón.", 8000, 9500],
      ["Late cien mil veces por día.", 9600, 11000],
    ]);
    expect(new Set(finales.map((f) => f.id)).size).toBe(3);
    expect(finales.every((f) => f.final && f.sessionId === "sesion-1")).toBe(true);
    // Lo ya dicho viaja como contexto del tramo siguiente.
    expect(previos).toEqual(["", "Hola a todos"]);
    // Mientras hay un tramo en camino se avisa con «…» y al terminar se limpia.
    expect(parciales[0]).toBe("…");
    expect(parciales.at(-1)).toBe("");
  });

  it("descarta lo que Whisper inventa sobre silencio", async () => {
    const { cola, finales } = armar(async () => ({
      status: 200,
      datos: { segmentos: [seg("Subtítulos realizados por la comunidad de Amara.org"), seg("  "), seg("Una idea real")] },
    }));
    cola.agregar(tramo(), 0);
    await vaciar(cola);
    expect(finales.map((f) => f.text)).toEqual(["Una idea real."]);
  });

  it("sin llave del estudio (403) cae al instante con el mensaje del servidor y deja de pedir", async () => {
    const pedir = vi.fn<PedirTramo>(async () => ({ status: 403, datos: { error: "Este estudio pide llave: entrá con el link del estudio (/vivo?llave=…)." } }));
    const { cola, fallas } = armar(pedir);
    cola.agregar(tramo(), 0);
    await vaciar(cola);
    cola.agregar(tramo(), 3000);
    await vaciar(cola);
    expect(fallas).toEqual(["Este estudio pide llave: entrá con el link del estudio (/vivo?llave=…)."]);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("un error suelto del servidor no lo tumba; tres seguidos sí", async () => {
    let n = 0;
    const { cola, finales, fallas } = armar(async () => {
      n++;
      if (n === 1) throw new Error("Failed to fetch");
      if (n === 2) return { status: 200, datos: { segmentos: [seg("sigo")] } };
      return { status: 502, datos: { error: "OpenAI 500" } };
    });
    for (let i = 0; i < 2; i++) {
      cola.agregar(tramo(), i * 3000);
      await vaciar(cola);
    }
    expect(finales).toHaveLength(1);
    expect(fallas).toEqual([]);
    for (let i = 0; i < 3; i++) {
      cola.agregar(tramo(), 9000 + i * 3000);
      await vaciar(cola);
    }
    expect(fallas).toEqual(["OpenAI 500"]);
  });

  it("el límite de pedidos (429) pierde ese tramo y sigue", async () => {
    let n = 0;
    const { cola, finales, fallas } = armar(async () => (++n === 1 ? { status: 429, datos: { error: "Demasiados pedidos" } } : { status: 200, datos: { segmentos: [seg("vuelve")] } }));
    cola.agregar(tramo(), 0);
    await vaciar(cola);
    cola.agregar(tramo(), 3000);
    await vaciar(cola);
    expect(fallas).toEqual([]);
    expect(finales.map((f) => f.text)).toEqual(["vuelve."]);
  });

  it("si el servidor se atrasa, tira los tramos más viejos y conserva los últimos", async () => {
    const atendidos: number[] = [];
    let soltar: () => void = () => {};
    const primero = new Promise<void>((r) => (soltar = r));
    let n = 0;
    const { cola, finales } = armar(async () => {
      const yo = ++n;
      if (yo === 1) await primero;
      atendidos.push(yo);
      return { status: 200, datos: { segmentos: [seg(`tramo ${yo}`)] } };
    });
    for (let i = 0; i < 8; i++) cola.agregar(tramo(), i * 1000);
    expect(cola.pendientes).toBe(5); // 1 en vuelo + 4 en espera
    soltar();
    await vaciar(cola);
    expect(finales.map((f) => f.startMs)).toEqual([0, 4000, 5000, 6000, 7000]);
  });

  it("al detener no emite más nada", async () => {
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => (soltar = r));
    const { cola, finales } = armar(async () => {
      await espera;
      return { status: 200, datos: { segmentos: [seg("tarde")] } };
    });
    cola.agregar(tramo(), 0);
    cola.detener();
    soltar();
    await new Promise((r) => setTimeout(r, 5));
    expect(finales).toEqual([]);
  });
});

describe("detección de celular", () => {
  afterEach(() => vi.unstubAllGlobals());
  const con = (userAgent: string, extra: object = {}) => vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 0, ...extra });

  it("Android e iPhone son celular; una compu no", () => {
    con("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
    expect(esMovil()).toBe(true);
    con("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1");
    expect(esMovil()).toBe(true);
    con("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36");
    expect(esMovil()).toBe(false);
    con("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36");
    expect(esMovil()).toBe(false);
  });

  it("un iPad que se presenta como Mac se reconoce por la pantalla táctil", () => {
    con("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", { maxTouchPoints: 5 });
    expect(esMovil()).toBe(true);
  });
});

describe("Subtitulador en celular", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  class Rec {
    static ultimo: Rec;
    continuous = true;
    interimResults = false;
    lang = "";
    onresult = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend = null;
    constructor() {
      Rec.ultimo = this;
    }
    start() {}
    stop() {}
  }

  it("va frase por frase (Android no tiene modo continuo de verdad)", () => {
    vi.stubGlobal("window", { webkitSpeechRecognition: Rec });
    new Subtitulador("s", { alParcial: () => {}, alFinal: () => {}, alError: () => {} }, { movil: true }).iniciar(0);
    expect(Rec.ultimo.continuous).toBe(false);
  });

  it("avisa las fallas que no se arreglan reintentando, y calla ante el silencio", () => {
    vi.stubGlobal("window", { webkitSpeechRecognition: Rec });
    const fallas: string[] = [];
    new Subtitulador("s", { alParcial: () => {}, alFinal: () => {}, alError: () => {}, alFalla: (c) => fallas.push(c) }).iniciar(0);
    Rec.ultimo.onerror?.({ error: "no-speech" });
    Rec.ultimo.onerror?.({ error: "audio-capture" });
    Rec.ultimo.onerror?.({ error: "network" });
    expect(fallas).toEqual(["audio-capture", "network"]);
  });
});
