import { describe, expect, it } from "vitest";
import { boceto } from "@/lib/boceto";
import { htmlBase } from "@/lib/documento";
import { TIPOS, type Slide } from "@/lib/lienzo";

const slide = (p: Partial<Slide>) => ({ tema: "T", titulo: "Título", idea: "", puntos: [], dato: null, tipo: "concepto", ...p }) as Slide;

describe("boceto inmediato", () => {
  it("dibuja algo para todos los tipos aunque no haya puntos ni dato", () => {
    for (const tipo of TIPOS) {
      const html = boceto({ tipo, puntos: [], dato: null });
      expect(html).toContain("<svg");
      expect(html).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("escapa lo que dijo el speaker", () => {
    const html = boceto({ tipo: "proceso", puntos: ["<img src=x onerror=1>"], dato: null });
    expect(html).not.toContain("<img");
  });

  it("el arco solo mide porcentajes de hasta 100", () => {
    const con = (valor: string) => boceto({ tipo: "dato", puntos: [], dato: { valor, etiqueta: "" } });
    expect(con("70%")).toContain("--hasta:0.3000");
    expect(con("300%")).not.toContain("--hasta");
    expect(con("1.200 millones")).not.toContain("--hasta");
  });

  it("solo dice «generando» si hay una slide interactiva en camino", () => {
    const rica = (estado: Slide["rica"]["estado"]) => htmlBase(slide({ rica: { estado } as Slide["rica"] }));
    expect(rica("generando")).toContain(">generando<");
    expect(rica("no")).not.toContain(">generando<");
    expect(rica("fallo")).not.toContain(">generando<");
  });

  it("sin puntos (la demostración del inicio) queda como estaba", () => {
    expect(htmlBase(slide({ puntos: undefined }))).not.toContain('class="bz"');
  });

  it("varía el dibujo por slide, con claves estables para el morph en vivo", () => {
    const formas = new Set(["s1", "s2", "s3", "s4", "s5", "s6"].map((id) => boceto({ tipo: "concepto", puntos: ["a", "b"], dato: null, id }).match(/data-forma="(\w+)"/)![1]));
    expect(formas.size).toBeGreaterThan(1);
    expect(formas.has("concepto")).toBe(false);
    const b = boceto({ tipo: "proceso", puntos: ["a", "b", "c"], dato: null, id: "s2" });
    expect(b).toMatch(/data-k="k0"/);
    expect(boceto({ tipo: "proceso", puntos: ["a"], dato: null, id: "s2" })).toBe(boceto({ tipo: "proceso", puntos: ["a"], dato: null, id: "s2" }));
  });
});
