import { describe, expect, it } from "vitest";
import { documentoSlide, PALETA_ACIDO } from "@/lib/documento";
import { mensajeArtista } from "@/lib/prompts";
import { cambiosDeRica, errorDeSintaxis, limpiarPieza, puntosSinDibujar, type Pieza } from "@/lib/piezas";

const pieza = (cambios: Partial<Pieza> = {}): Pieza => ({ id: "s1-1-0", codigo: "x", hasta: 3, estado: "lista", ...cambios });
const slide = (rica = {}) => ({
  puntos: ["a", "b", "c", "d"],
  rica: { estado: "lista", html: "LG.escena3d({})", puntosAlPedir: 2, ...rica },
});

describe("piezas del 3D vivo", () => {
  it("dibuja solo lo que se sumó después de pedir la interactiva", () => {
    expect(puntosSinDibujar(slide())).toEqual(["c", "d"]);
    expect(puntosSinDibujar(slide({ piezas: [pieza()] }))).toEqual(["d"]);
    expect(puntosSinDibujar(slide({ piezas: [pieza({ hasta: 4, estado: "fallo" })] }))).toEqual([]);
  });

  it("va de a una, y solo si hay una escena 3D en pantalla", () => {
    expect(puntosSinDibujar(slide({ piezas: [pieza({ estado: "probando" })] }))).toEqual([]);
    expect(puntosSinDibujar(slide({ estado: "generando" }))).toEqual([]);
    expect(puntosSinDibujar(slide({ html: "<p>2D</p>" }))).toEqual([]);
  });

  it("al iframe le llegan los textos nuevos y las piezas que no fallaron", () => {
    const r = cambiosDeRica(slide({ piezas: [pieza(), pieza({ id: "mala", estado: "fallo" })] }));
    expect(r).toEqual({ lgSuma: ["c", "d"], lgPiezas: [{ id: "s1-1-0", codigo: "x" }] });
  });

  it("limpia los envoltorios que agregan los modelos", () => {
    expect(limpiarPieza("```js\n<script type=\"module\">\nimport * as LG from 'lg-kit';\nesc.agregar(p);\n</script>\n```")).toBe("esc.agregar(p);");
  });

  it("detecta una pieza mal escrita sin ejecutarla", () => {
    expect(errorDeSintaxis("const = ;")).toBeTruthy();
    expect(errorDeSintaxis("await LG.tween(1); throw new Error()")).toBeNull();
  });

  it("el pedido lleva la escena actual y solo la idea nueva", () => {
    const m = mensajeArtista({
      brief: { contexto: "", glosario: [], paleta: { fondo: "", texto: "", acento: "", acento2: "" } },
      titulo: "Motor", idea: "", visualIdea: "", transcripcion: "", errorAnterior: null,
      codigoAnterior: "ESCENA", sumar: ["El turbo mete más aire"],
    });
    expect(m).toContain("ESCENA");
    expect(m).toContain("«El turbo mete más aire»");
  });
});

it("el código que corre dentro del iframe es JavaScript válido", () => {
  const doc = documentoSlide("", PALETA_ACIDO, "t");
  expect(() => new Function(doc.split("<script>")[1].split("</script>")[0])).not.toThrow();
});
