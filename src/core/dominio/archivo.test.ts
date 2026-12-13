import { describe, expect, it } from "vitest";
import {
  alternarReel,
  chequearPublicacion,
  linkPublico,
  mailDeCuenta,
  nuevoId,
  revisionDe,
  rutaDeClip,
  rutaDeMiniatura,
  tituloDe,
  tituloInicial,
  type CharlaGuardada,
  type ReelGuardado,
  type SlideGuardada,
} from "./archivo";

const charla = (estado: CharlaGuardada["estado"]) => ({ estado }) as CharlaGuardada;
const reels = (...estados: ReelGuardado["estado"][]) => estados.map((estado) => ({ estado }) as ReelGuardado);
const slides = (n: number) => Array.from({ length: n }, () => ({}) as SlideGuardada);

describe("archivo: reglas de lo que queda guardado", () => {
  it("nuevoId arma un UUID v4 válido con el azar que le den", () => {
    expect(nuevoId((n) => Array.from({ length: n }, (_, i) => i * 17))).toBe("00112233-4455-4677-8899-aabbccddeeff");
    expect(nuevoId((n) => new Array(n).fill(0xffffffff))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it("se ingresa con mail o solo con usuario (se completa el dominio)", () => {
    expect(mailDeCuenta(" SpeackerTest ")).toBe("speackertest@liveguide.test");
    expect(mailDeCuenta("Facu@Ejemplo.com")).toBe("facu@ejemplo.com");
    expect(mailDeCuenta("")).toBe("");
  });

  it("las rutas del bucket siguen el contrato <charla>/<reel>.ext", () => {
    expect(rutaDeClip("c1", "r1", "video/mp4;codecs=avc1")).toBe("c1/r1.mp4");
    expect(rutaDeClip("c1", "r1", "video/webm")).toBe("c1/r1.webm");
    expect(rutaDeMiniatura("c1", "r1")).toBe("c1/r1.jpg");
    expect(linkPublico("https://liveguide.app/", "ABCDE")).toBe("https://liveguide.app/s/ABCDE");
  });

  it("el título nace de lo que el speaker dijo que iba a contar", () => {
    expect(tituloInicial("  cómo funciona el corazón, para estudiantes.  Segunda frase.")).toBe("Cómo funciona el corazón, para estudiantes");
    expect(tituloInicial("")).toBeNull();
    expect(tituloInicial("palabra ".repeat(40))!.length).toBeLessThanOrEqual(80);
    expect(tituloDe({ titulo: " ", codigo: "ABCDE" })).toBe("Charla ABCDE");
    expect(tituloDe({ titulo: "El corazón", codigo: "ABCDE" })).toBe("El corazón");
  });

  it("aprobar y descartar van y vuelven; en una charla publicada, aprobar publica", () => {
    expect(alternarReel("borrador", "aprobar", "terminada")).toBe("aprobado");
    expect(alternarReel("aprobado", "aprobar", "terminada")).toBe("borrador");
    expect(alternarReel("descartado", "aprobar", "terminada")).toBe("aprobado");
    expect(alternarReel("borrador", "descartar", "terminada")).toBe("descartado");
    expect(alternarReel("descartado", "descartar", "terminada")).toBe("borrador");
    expect(alternarReel("aprobado", "descartar", "terminada")).toBe("descartado");
    expect(alternarReel("borrador", "aprobar", "publicada")).toBe("publicado");
    expect(alternarReel("publicado", "aprobar", "publicada")).toBe("borrador");
  });

  it("cuenta la revisión de los reels", () => {
    expect(revisionDe(reels("borrador", "aprobado", "aprobado", "descartado", "publicado"))).toEqual({ total: 5, aprobados: 2, publicados: 1, descartados: 1, sinRevisar: 1 });
  });

  it("publicar: no en vivo, no vacía; sin reels aprobados avisa que salen solo las slides", () => {
    expect(chequearPublicacion({ charla: charla("en_vivo"), slides: slides(2), reels: [] })).toMatchObject({ puede: false });
    expect(chequearPublicacion({ charla: charla("terminada"), slides: [], reels: reels("borrador") })).toMatchObject({ puede: false });
    expect(chequearPublicacion({ charla: charla("terminada"), slides: slides(1), reels: reels("borrador", "descartado") })).toEqual({
      puede: true,
      motivo: "Sin reels aprobados se publican solo las slides.",
    });
    expect(chequearPublicacion({ charla: charla("terminada"), slides: slides(1), reels: reels("aprobado") })).toEqual({ puede: true, motivo: null });
    expect(chequearPublicacion({ charla: charla("terminada"), slides: [], reels: reels("aprobado") })).toEqual({ puede: true, motivo: null });
    // Ya publicada: solo hay algo para publicar si quedó algún aprobado sin salir.
    expect(chequearPublicacion({ charla: charla("publicada"), slides: slides(1), reels: reels("publicado") })).toMatchObject({ puede: false });
    expect(chequearPublicacion({ charla: charla("publicada"), slides: slides(1), reels: reels("publicado", "aprobado") })).toMatchObject({ puede: true });
  });
});
