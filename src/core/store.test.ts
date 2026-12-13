import { describe, expect, it, vi } from "vitest";
import { crearLector, crearStore, superficial } from "./store";

type E = { n: number; otro: string };
type Ev = { tipo: "sumar"; cuanto: number } | { tipo: "nada" };
const reducir = (e: E, ev: Ev): readonly [E, readonly string[]] =>
  ev.tipo === "sumar" ? [{ ...e, n: e.n + ev.cuanto }, [`sumado ${ev.cuanto}`]] : [e, []];

describe("store", () => {
  it("aplica eventos, avisa solo si cambió y entrega los efectos", () => {
    const s = crearStore(reducir, { n: 0, otro: "x" });
    const alCambio = vi.fn();
    const efectos: string[] = [];
    s.suscribir(alCambio);
    s.alEfecto((ef) => efectos.push(ef));
    s.despachar({ tipo: "sumar", cuanto: 2 });
    s.despachar({ tipo: "nada" });
    expect(s.obtener().n).toBe(2);
    expect(alCambio).toHaveBeenCalledTimes(1);
    expect(efectos).toEqual(["sumado 2"]);
  });

  it("encola lo que se despacha desde un suscriptor o un efecto", () => {
    const s = crearStore(reducir, { n: 0, otro: "x" });
    const vistos: number[] = [];
    s.suscribir(() => vistos.push(s.obtener().n));
    s.alEfecto((ef) => ef === "sumado 1" && s.despachar({ tipo: "sumar", cuanto: 10 }));
    s.despachar({ tipo: "sumar", cuanto: 1 });
    expect(vistos).toEqual([1, 11]);
  });

  it("deja de avisar al desuscribirse", () => {
    const s = crearStore(reducir, { n: 0, otro: "x" });
    const fn = vi.fn();
    s.suscribir(fn)();
    s.despachar({ tipo: "sumar", cuanto: 1 });
    expect(fn).not.toHaveBeenCalled();
  });

  it("le pasa el reloj inyectado al reductor y deja espiar los eventos", () => {
    const tiempos: number[] = [];
    const s = crearStore<number, "tic">((e, _ev, ahora) => (tiempos.push(ahora), e + 1), 0, { ahora: () => 42 });
    const espia = vi.fn();
    s.alEvento(espia);
    s.despachar("tic");
    expect(tiempos).toEqual([42]);
    expect(espia).toHaveBeenCalledWith("tic", 1);
  });
});

describe("lector para React", () => {
  it("devuelve la misma referencia mientras lo elegido no cambie", () => {
    const s = crearStore(reducir, { n: 0, otro: "x" });
    const selector = vi.fn((e: E) => ({ doble: e.n * 2 }));
    const leer = crearLector(s.obtener, selector, superficial);
    const a = leer();
    expect(leer()).toBe(a);
    expect(selector).toHaveBeenCalledTimes(1);
    s.despachar({ tipo: "sumar", cuanto: 0 }); // estado nuevo, mismo valor elegido
    expect(leer()).toBe(a);
    s.despachar({ tipo: "sumar", cuanto: 1 });
    expect(leer()).toEqual({ doble: 2 });
  });

  it("superficial compara un nivel", () => {
    expect(superficial({ a: 1, b: "x" }, { a: 1, b: "x" })).toBe(true);
    expect(superficial({ a: 1 }, { a: 1, b: 2 } as { a: number })).toBe(false);
    expect(superficial([1, 2], [1, 2])).toBe(true);
    expect(superficial({ a: {} }, { a: {} })).toBe(false);
  });
});
