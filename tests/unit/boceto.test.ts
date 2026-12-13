import { describe, expect, it } from "vitest";
import { DIBUJOS } from "@/core/dominio/dibujo";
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

  it("dibuja todas las formas con cualquier cantidad de puntos, sin nodos vacíos", () => {
    for (const dibujo of DIBUJOS)
      for (const puntos of [[], ["a"], ["a", "b"], ["a", "b", "c", "d"]]) {
        const html = boceto({ tipo: "concepto", puntos, dato: null, dibujo }, true);
        expect(html).toContain(`data-k="${dibujo}"`);
        expect(html).not.toMatch(/NaN|undefined|Infinity/);
        expect(html.match(/class="bz-e/g)?.length ?? 0).toBe(puntos.length);
      }
  });

  it("sin elección del director, dos conceptos seguidos no se ven iguales", () => {
    const forma = (id: string) => /data-k="(\w+)"/.exec(boceto({ tipo: "concepto", puntos: ["a"], dato: null, id }, true))?.[1];
    expect(new Set([forma("s1"), forma("s2"), forma("s3")]).size).toBe(3);
  });

  it("V1 conserva el boceto de siempre; V2 (Mateo) alterna mecanismo con capas y relato con momentos", () => {
    const largo = "Una etiqueta bastante larga que supera los cincuenta y dos caracteres sin duda";
    const v1 = boceto({ tipo: "mecanismo", puntos: [largo, "b"], dato: null, id: "s2" });
    const v2 = boceto({ tipo: "mecanismo", puntos: [largo, "b"], dato: null, id: "s2" }, true);
    expect(v1).not.toBe(v2);
    expect(boceto({ tipo: "mecanismo", puntos: ["a"], dato: null, id: "s2" })).toBe(boceto({ tipo: "mecanismo", puntos: ["a"], dato: null, id: "s3" }));
    expect(v1).toContain("…");
    expect(v2).toContain("cincuenta y dos");
    expect(boceto({ tipo: "historia", puntos: ["a", "b"], dato: null })).not.toBe(boceto({ tipo: "historia", puntos: ["a", "b"], dato: null }, true));
    expect(htmlBase(slide({ idea: "x".repeat(180) }))).not.toBe(htmlBase(slide({ idea: "x".repeat(180) }), true));
  });
});
