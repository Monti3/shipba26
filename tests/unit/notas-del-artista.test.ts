import { describe, expect, it } from "vitest";
import { limpiarFragmento } from "@/lib/documento";
import { limpiarPieza } from "@/lib/piezas";

const CODIGO = `<style>.x{color:red}</style>\n<div id="a">Hola</div>\n<script type="module">\nimport * as LG from 'lg-kit';\nif (1<2) LG.titulo('Eclipse');\n</script>`;
const NOTAS = "Hay que escribir una escena 3D de eclipse: Sol, Luna y Tierra en línea. Si a<b, al = max(0, 1 - |a-180|/25). Uso un <script> con el kit.";

describe("las notas del artista nunca llegan a la pantalla", () => {
  it("las saca de antes, de después y del medio", () => {
    expect(limpiarFragmento(`${NOTAS}\n\n${CODIGO}`)).toBe(CODIGO);
    expect(limpiarFragmento(`${CODIGO}\n\nListo: la Luna gira sola.`)).toBe(CODIGO);
    expect(limpiarFragmento(`${NOTAS}\n\`\`\`html\n${CODIGO}\n\`\`\`\nListo.`)).toBe(CODIGO);
    expect(limpiarFragmento("<style>.x{}</style>\nAhora el código:\n<script>1</script>")).toBe("<style>.x{}</style>\n<script>1</script>");
  });

  it("sirve aunque el código venga pegado a la nota", () => {
    expect(limpiarFragmento("Lo dejo simple: tocar usa LG.etiqueta.<script type=\"module\">1</script>")).toBe("<script type=\"module\">1</script>");
  });

  it("no toca una slide limpia ni una cortada, y sin código no devuelve nada", () => {
    expect(limpiarFragmento(CODIGO)).toBe(CODIGO);
    expect(limpiarFragmento("<style>.x{}</style><script>const a = 1;")).toBe("<style>.x{}</style><script>const a = 1;");
    expect(limpiarFragmento("No puedo dibujar eso.")).toBe("");
  });

  it("tampoco rompen una pieza nueva", () => {
    const pieza = "const p = LG.pieza('esfera');\nesc.agregar(p);";
    expect(limpiarPieza(`Pongo la Luna al costado, en x=1.8.\n\n${pieza}`)).toBe(pieza);
    expect(limpiarPieza(`Va la Luna:\n\`\`\`js\n${pieza}\n\`\`\`\nListo.`)).toBe(pieza);
    expect(limpiarPieza(pieza)).toBe(pieza);
  });
});
