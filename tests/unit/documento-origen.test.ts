import { describe, expect, it } from "vitest";
import { documentoSlide, origenDelKit, SITIO_PUBLICO } from "@/lib/documento";
import { BRIEF_POR_DEFECTO } from "@/lib/brief";

const PALETA = BRIEF_POR_DEFECTO.paleta;

const sitio = (url: string) => new URL(url);

describe("origenDelKit", () => {
  it("usa el propio sitio en producción y en local", () => {
    expect(origenDelKit(sitio("http://localhost:3000/vivo"))).toBe("http://localhost:3000");
    expect(origenDelKit(sitio("https://liveguide-seven.vercel.app/vivo"))).toBe("https://liveguide-seven.vercel.app");
  });

  it("en una versión de prueba protegida usa el sitio público", () => {
    expect(origenDelKit(sitio("https://liveguide-git-mateo-youtube-talk-monti3s-projects.vercel.app/vivo"))).toBe(
      "https://liveguide-seven.vercel.app",
    );
  });
});

describe("origen del kit por política", () => {
  const conVentana = (url: string, fn: () => void) => {
    const g = globalThis as unknown as { window?: unknown };
    const previo = g.window;
    g.window = { location: new URL(url) };
    try {
      fn();
    } finally {
      g.window = previo;
    }
  };
  const PREVIEW = "https://liveguide-git-algo-monti3s-projects.vercel.app/vivo";

  it("V1 (por defecto) carga siempre desde su propio origen, aunque sea una preview protegida", () => {
    conVentana(PREVIEW, () => {
      const doc = documentoSlide("<p>x</p>", PALETA, "t");
      expect(doc).toContain(`"lg-kit":"https://liveguide-git-algo-monti3s-projects.vercel.app/kit/lg-kit.js"`);
      expect(doc).not.toContain(SITIO_PUBLICO);
    });
  });

  it("V2 en una preview protegida usa el sitio público para el kit, three y la CSP", () => {
    conVentana(PREVIEW, () => {
      const doc = documentoSlide("<p>x</p>", PALETA, "t", false, { kitPublico: true });
      expect(doc).toContain(`"three":"${SITIO_PUBLICO}/vendor/three/three.module.js"`);
      expect(doc).toContain(`"lg-kit":"${SITIO_PUBLICO}/kit/lg-kit.js"`);
      expect(doc).toContain(`script-src 'unsafe-inline' ${SITIO_PUBLICO};`);
    });
  });

  it("V2 fuera de una preview no cambia nada y nunca acepta un host parecido", () => {
    conVentana("http://localhost:3301/vivo?motor=v2", () => {
      expect(documentoSlide("x", PALETA, "t", false, { kitPublico: true })).not.toContain(SITIO_PUBLICO);
    });
    expect(origenDelKit(sitio("https://monti3s-projects.vercel.app.evil.io/"))).toBe("https://monti3s-projects.vercel.app.evil.io");
    expect(origenDelKit(sitio("https://x.y-monti3s-projects.vercel.app/"))).toBe("https://x.y-monti3s-projects.vercel.app");
  });
});
