import { describe, expect, it } from "vitest";
import { actualizarRica, aplicarLectura as aplicarConPolitica, lienzoVacio, resumenParaIA, type EstadoLienzo, type Lectura } from "@/lib/lienzo";
import { conRitmo } from "@/lib/ritmo";
import { POLITICA_ESTUDIO } from "@/core/dominio/politica";

const aplicarLectura = (e: EstadoLienzo, l: Lectura, tMs: number, ventana: string) => aplicarConPolitica(e, l, tMs, ventana, POLITICA_ESTUDIO);

const lectura = (cambios: Partial<Lectura> = {}): Lectura => ({
  tema: "LiveGuide",
  tipo: "proceso",
  accion: "nueva",
  titulo: "Cómo funciona",
  idea: "Escucha, entiende y dibuja",
  puntos: ["El micrófono escucha la voz"],
  dato: null,
  visual_rico: false,
  visual_idea: null,
  confianza: 0.9,
  ...cambios,
});
const { estado } = aplicarLectura(lienzoVacio(), lectura(), 0, "");
const otra = lectura({ titulo: "Publica la charla", puntos: ["Quedan los subtítulos"] });

describe("conRitmo", () => {
  it("hablando rápido, la idea nueva se suma a la slide que recién apareció", () => {
    const r = aplicarLectura(estado, conRitmo(estado, otra, 5000), 5000, "");
    expect(r.estado.orden).toEqual(["s1"]);
    expect(r.estado.slides.s1.puntos).toEqual(["El micrófono escucha la voz", "Quedan los subtítulos"]);
  });

  it("no pierde la cifra ni una idea sin puntos", () => {
    const l = conRitmo(estado, lectura({ puntos: [], titulo: "Es rápido", dato: { valor: "8 s", etiqueta: "por slide" } }), 5000);
    expect(l).toMatchObject({ accion: "ampliar", puntos: ["8 s por slide", "Es rápido"], dato: null });
  });

  it("pasado el mínimo avanza; otro tema espera menos y una interactiva, más", () => {
    expect(conRitmo(estado, otra, 8000).accion).toBe("nueva");
    expect(conRitmo(estado, lectura({ tema: "Eclipses" }), 5000).accion).toBe("nueva");
    const conRica = actualizarRica(estado, "s1", { estado: "generando" });
    expect(conRitmo(conRica, otra, 9000).accion).toBe("ampliar");
    expect(conRitmo(conRica, otra, 10_000).accion).toBe("nueva");
  });

  it("la primera slide sale enseguida", () => {
    expect(conRitmo(lienzoVacio(), otra, 0).accion).toBe("nueva");
  });

  it("el estudio avisa al director cuándo juntar y cuándo pasar a otra", () => {
    const resumen = (tMs: number) => resumenParaIA(estado, tMs, POLITICA_ESTUDIO);
    expect(resumen(5000).indicaciones?.[0]).toContain("recién apareció");
    expect(resumen(20_000).indicaciones?.[0]).toContain("Juntá");
    expect(resumen(32_000)).toMatchObject({ actual: { completa: true } });
    expect(resumen(32_000).indicaciones?.[0]).toContain("COMPLETA");
  });

  it("un pitch con una idea cada 10 s no queda atrás, aunque cada slide espere su interactiva", () => {
    let e = lienzoVacio();
    [0, 10, 20, 30, 40].forEach((t, i) => {
      e = aplicarLectura(e, conRitmo(e, lectura({ titulo: `Idea ${i}`, puntos: [] }), t * 1000), t * 1000, "").estado;
      e = actualizarRica(e, e.actual!, { estado: "generando" });
    });
    expect(e.orden).toHaveLength(5);
  });

  it("si la slide está llena, lo nuevo no se pierde: pasa a otra", () => {
    const llena = { ...estado, slides: { s1: { ...estado.slides.s1, puntos: ["a", "b", "c", "d"] } } };
    expect(conRitmo(llena, otra, 6000).accion).toBe("nueva");
  });
});
