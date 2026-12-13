import { describe, expect, it } from "vitest";
import { actualizarRica, aplicarLectura, lienzoVacio, type Lectura } from "@/lib/lienzo";
import { conRitmo } from "@/lib/ritmo";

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
    expect(conRitmo(estado, otra, 15_000).accion).toBe("nueva");
    expect(conRitmo(estado, lectura({ tema: "Eclipses" }), 10_000).accion).toBe("nueva");
    const conRica = actualizarRica(estado, "s1", { estado: "generando" });
    expect(conRitmo(conRica, otra, 15_000).accion).toBe("ampliar");
    expect(conRitmo(conRica, otra, 21_000).accion).toBe("nueva");
  });

  it("la primera slide sale enseguida", () => {
    expect(conRitmo(lienzoVacio(), otra, 0).accion).toBe("nueva");
  });
});
