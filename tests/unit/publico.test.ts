import { describe, expect, it } from "vitest";
import { actualizarRica, aplicarLectura, lienzoVacio, type Lectura } from "@/lib/lienzo";
import { canalDe, lienzoPublico, nuevoCodigo } from "@/lib/publico";

const paleta = { fondo: "#000", texto: "#fff", acento: "#0f0", acento2: "#0ff" };
const lectura: Lectura = {
  tema: "Tema",
  tipo: "proceso",
  accion: "nueva",
  titulo: "Uno",
  idea: "Idea",
  puntos: ["a"],
  dato: { valor: "9", etiqueta: "de 10" },
  visual_rico: true,
  visual_idea: "algo",
  confianza: 0.9,
};

describe("nuevoCodigo", () => {
  it("son 5 letras mayúsculas, sin las que se confunden al leerlas (I, L, O)", () => {
    for (let i = 0; i < 500; i++) {
      const c = nuevoCodigo();
      expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);
    }
  });

  it("no se repite en la práctica", () => {
    const vistos = new Set(Array.from({ length: 300 }, nuevoCodigo));
    expect(vistos.size).toBeGreaterThan(295);
  });

  it("sobrevive a un viaje por la URL: /s/[codigo] lo pasa a mayúsculas", () => {
    const c = nuevoCodigo();
    expect(c.toLowerCase().toUpperCase()).toBe(c);
    expect(encodeURIComponent(c)).toBe(c);
  });
});

describe("canalDe", () => {
  it("arma el nombre del canal de la charla", () => {
    expect(canalDe("ABCDE")).toBe("charla:ABCDE");
  });
});

describe("lienzoPublico", () => {
  const base = aplicarLectura(lienzoVacio(), lectura, 1000, "transcripción privada del speaker").estado;

  it("manda lo justo de cada slide: nada de transcripción ni estado interno", () => {
    const p = lienzoPublico(base, paleta);
    expect(p).toMatchObject({ orden: ["s1"], actual: "s1", paleta });
    expect(Object.keys(p.slides.s1).sort()).toEqual(
      ["dato", "id", "idea", "puntos", "rica", "tema", "tipo", "titulo", "versionBase"].sort(),
    );
    expect(JSON.stringify(p)).not.toContain("transcripción privada");
  });

  it("el HTML de la slide rica solo viaja cuando ya está probada («lista»)", () => {
    for (const estado of ["generando", "probando", "fallo"] as const) {
      const l = actualizarRica(base, "s1", { estado, html: "<p>a medio hacer</p>", version: 2 });
      expect(lienzoPublico(l, paleta).slides.s1.rica).toEqual({ estado, html: null, version: 2 });
    }
    const lista = actualizarRica(base, "s1", { estado: "lista", html: "<p>ok</p>", version: 3 });
    expect(lienzoPublico(lista, paleta).slides.s1.rica).toEqual({ estado: "lista", html: "<p>ok</p>", version: 3 });
  });

  it("ignora ids del orden que no tienen slide", () => {
    const roto = { ...base, orden: ["s1", "fantasma"] };
    expect(Object.keys(lienzoPublico(roto, paleta).slides)).toEqual(["s1"]);
  });
});
