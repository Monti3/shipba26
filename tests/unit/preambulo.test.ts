import { describe, expect, it } from "vitest";
import { limpiarFragmento } from "../../src/lib/documento";
import { prefijoEjecutable } from "../../src/lib/progresivo";

describe("la prosa del modelo nunca llega a la slide", () => {
  const plan = "need to build: surface z=f(x,y) over square base. Write code.\n";
  const codigo = '<style>.a{}</style><div class="a">Hola</div><script type="module">LG.titulo("x");</script>';
  it("limpiarFragmento saca el plan de antes y la explicación de después", () => {
    expect(limpiarFragmento(plan + codigo + "\nListo, esto dibuja la superficie.")).toBe(codigo);
    expect(limpiarFragmento("Acá va:\n```html\n" + codigo + "\n```")).toBe(codigo);
  });
  it("el dibujo progresivo espera al primer tag", () => {
    expect(prefijoEjecutable(plan)).toBeNull();
    expect(prefijoEjecutable(plan + codigo)?.html).not.toContain("need to build");
  });
});
