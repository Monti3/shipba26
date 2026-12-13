import { describe, expect, it } from "vitest";
import { MensajeEstudioSchema } from "../dominio/enlace";
import { emisionInicial, emitirTablero, type SlideFuente } from "./emision";

const pieza = (id: string, estado: string) => ({ id, codigo: `esc.agregar(${id})`, estado, hasta: 2 });
const tablero = (rica: Partial<SlideFuente["rica"]>) => ({
  orden: ["s1"],
  actual: "s1",
  slides: {
    s1: {
      id: "s1", tema: "t", tipo: "mecanismo" as const, titulo: "T", idea: "", puntos: ["a", "b"], dato: null, versionBase: 1,
      rica: { estado: "lista" as const, version: 1, html: "x", puntosAlPedir: 1, ...rica },
    },
  },
});

describe("el 3D que crece llega al público", () => {
  it("manda la pieza recién cuando anduvo en la pantalla del speaker", () => {
    const [antes] = emitirTablero(emisionInicial(), tablero({ piezas: [pieza("p0", "probando")] }), null);
    expect(antes.slides.s1.sumas).toEqual({ desde: 1, piezas: [] });
    const [, mensajes] = emitirTablero(antes, tablero({ piezas: [pieza("p0", "lista")] }), null);
    expect(mensajes).toHaveLength(1);
    const leido = MensajeEstudioSchema.parse({ ...mensajes[0], v: 2, e: "x", t: 0 });
    expect(leido.k === "slide" && leido.slide.sumas?.piezas).toEqual([{ id: "p0", codigo: "esc.agregar(p0)" }]);
  });

  it("una pieza fallida no sale nunca, y sin nada sumado no viaja el campo", () => {
    expect(emitirTablero(emisionInicial(), tablero({ piezas: [pieza("p0", "fallo")] }), null)[0].slides.s1.sumas?.piezas).toEqual([]);
    expect(emitirTablero(emisionInicial(), tablero({ puntosAlPedir: 2 }), null)[0].slides.s1.sumas).toBeUndefined();
  });
});
