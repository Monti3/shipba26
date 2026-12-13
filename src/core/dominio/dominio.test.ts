import { describe, expect, it } from "vitest";
import * as lib from "@/lib/lienzo";
import { lectura, lecturaRica, segmento } from "../pruebas/fabricas";
import { armarVentana, tocaLeer } from "./cadencia";
import { LecturaSchema } from "./lectura";
import { actualizarRica, aplicarLectura, unirTranscripcion } from "./lienzo";
import { estaCompleta, POLITICA_LEGADA, POLITICA_V2 } from "./politica";
import { registrar, resumir, type Medicion } from "./metricas";
import { palabrasDe } from "./segmento";
import { CharlaSchema, CodigoSchema, nuevoCodigo } from "./sesion";
import { leerAvisoSlide, lienzoVacio, LienzoSchema, puedePasar, tokenDe } from "./slide";

describe("segmento", () => {
  it("reparte las palabras en la duración si no vienen con tiempos", () => {
    const p = palabrasDe(segmento(0, 2, "uno dos"));
    expect(p).toEqual([
      { w: "uno", startMs: 0, endMs: 1000 },
      { w: "dos", startMs: 1000, endMs: 2000 },
    ]);
  });
});

describe("cadencia del director", () => {
  it("la primera lectura llega antes: 2,5 s con frase cerrada, 4 s sí o sí", () => {
    expect(tocaLeer(segmento(0, 2, "Frase."), 0, false)).toBe(false);
    expect(tocaLeer(segmento(0, 3, "Frase."), 0, false)).toBe(true);
    expect(tocaLeer(segmento(0, 3, "frase abierta"), 0, false)).toBe(false);
    expect(tocaLeer(segmento(0, 4, "frase abierta"), 0, false)).toBe(true);
  });
  it("después, no lee antes de los 5 s", () => {
    expect(tocaLeer(segmento(10, 14, "Frase."), 10000, false)).toBe(false);
  });
  it("a los 5 s lee solo si cerró la frase", () => {
    expect(tocaLeer(segmento(10, 16, "Frase cerrada."), 10000, false)).toBe(true);
    expect(tocaLeer(segmento(10, 16, "frase abierta"), 10000, false)).toBe(false);
  });
  it("a los 8 s lee sí o sí, y al finalizar también", () => {
    expect(tocaLeer(segmento(10, 18, "sin cerrar"), 10000, false)).toBe(true);
    expect(tocaLeer(segmento(0, 1, "corto"), 0, true)).toBe(true);
  });
  it("la ventana cubre los últimos 45 s y separa lo nuevo", () => {
    const segs = [segmento(0, 5, "Viejo."), segmento(50, 55, "Reciente."), segmento(55, 60, "Nuevo.")];
    const v = armarVentana(segs, 2)!;
    expect(v).toEqual({ tMs: 60000, ventana: "Reciente. Nuevo.", nuevo: "Nuevo.", segundos: 10 });
    expect(armarVentana([], 0)).toBeNull();
  });
});

describe("lectura", () => {
  it("recorta los puntos de más en vez de rechazar la lectura", () => {
    const l = LecturaSchema.parse({ ...lectura(), puntos: ["1", "2", "3", "4", "5", "6"] });
    expect(l.puntos).toHaveLength(4);
  });
  it("rechaza lo que no es una lectura", () => {
    expect(LecturaSchema.safeParse({ ...lectura(), accion: "borrar" }).success).toBe(false);
    expect(LecturaSchema.safeParse({ ...lectura(), confianza: 2 }).success).toBe(false);
  });
});

describe("tablero", () => {
  it("la primera lectura crea la slide aunque diga «seguir»", () => {
    const r = aplicarLectura(lienzoVacio(), lectura({ accion: "seguir" }), 1000, "texto");
    expect(r.efecto).toBe("nueva");
    expect(r.estado.orden).toEqual(["s1"]);
    expect(r.estado.actual).toBe("s1");
    expect(r.cerrada).toBeNull();
  });

  it("«ampliar» hace crecer la slide actual sin reemplazarla", () => {
    const uno = aplicarLectura(lienzoVacio(), lectura(), 1000, "a").estado;
    const r = aplicarLectura(uno, lectura({ accion: "ampliar", titulo: "", puntos: ["late"] }), 2000, "a b");
    const s = r.estado.slides.s1;
    expect(r.efecto).toBe("ampliada");
    expect(s.titulo).toBe("Qué es el corazón");
    expect(s.puntos).toEqual(["late"]);
    expect(s.versionBase).toBe(2);
    expect(r.estado.orden).toEqual(["s1"]);
  });

  it("«seguir» no toca lo visible", () => {
    const uno = aplicarLectura(lienzoVacio(), lectura(), 1000, "a").estado;
    const r = aplicarLectura(uno, lectura({ accion: "seguir", titulo: "Otro" }), 2000, "a b");
    expect(r.efecto).toBe("nada");
    expect(r.estado.slides.s1.titulo).toBe("Qué es el corazón");
    expect(r.estado.slides.s1.versionBase).toBe(1);
  });

  it("«nueva» informa qué slide quedó atrás y agrupa por tema sin duplicar por mayúsculas", () => {
    const uno = aplicarLectura(lienzoVacio(), lectura(), 1000, "a").estado;
    const r = aplicarLectura(uno, lectura({ tema: "CORAZÓN", titulo: "Válvulas" }), 9000, "b");
    expect(r.cerrada?.id).toBe("s1");
    expect(r.estado.temas).toEqual(["Corazón"]);
    expect(r.estado.slides.s2.tema).toBe("Corazón");
  });

  it("pide la slide rica cuando la explicación lo sostiene, una sola vez", () => {
    const r = aplicarLectura(lienzoVacio(), lecturaRica(), 1000, "a");
    expect(r.pedirRica).toBe("s1");
    const generando = actualizarRica(r.estado, "s1", { estado: "generando" });
    expect(aplicarLectura(generando, lecturaRica({ accion: "seguir" }), 2000, "a b").pedirRica).toBeNull();
  });

  it("no pide slide rica con confianza baja o tipo que no la admite", () => {
    expect(aplicarLectura(lienzoVacio(), lecturaRica({ confianza: 0.3 }), 0, "").pedirRica).toBeNull();
    expect(aplicarLectura(lienzoVacio(), lecturaRica({ tipo: "historia" }), 0, "").pedirRica).toBeNull();
  });

  it("une ventanas solapadas sin repetir texto", () => {
    expect(unirTranscripcion("", "hola")).toBe("hola");
    expect(unirTranscripcion("hola que", "hola que tal")).toBe("hola que tal");
    expect(unirTranscripcion("uno dos", "tres")).toBe("uno dos tres");
  });

  it("el estado que produce cumple el contrato", () => {
    const r = aplicarLectura(lienzoVacio(), lecturaRica(), 1000, "a");
    expect(LienzoSchema.safeParse(r.estado).success).toBe(true);
  });

  // Mientras dure la migración: el core y src/lib/lienzo.ts tienen que decidir lo mismo, con las dos políticas.
  it.each([
    ["legada (V1)", POLITICA_LEGADA],
    ["V2 (ensayo)", POLITICA_V2],
  ])("decide igual que src/lib/lienzo.ts con la política %s", (_n, politica) => {
    const guion = [
      lectura({ puntos: ["uno", "dos"] }),
      lectura({ accion: "ampliar", puntos: ["uno", "tres"] }),
      lectura({ accion: "ampliar", puntos: ["uno", "dos en otras palabras"] }),
      lecturaRica({ accion: "seguir", tipo: "proceso" }),
      lecturaRica({ accion: "nueva", titulo: "Cómo late", tema: "corazón", puntos: ["tres", "late"] }),
      lectura({ accion: "ampliar", dato: { valor: "70", etiqueta: "latidos" } }),
    ];
    let nuestro = lienzoVacio();
    let suyo = lib.lienzoVacio();
    guion.forEach((l, i) => {
      const a = aplicarLectura(nuestro, l, i * 6000, `ventana ${i}`, politica);
      const b = lib.aplicarLectura(suyo, l, i * 6000, `ventana ${i}`, politica);
      expect({ estado: a.estado, efecto: a.efecto, pedirRica: a.pedirRica }).toEqual(b);
      nuestro = a.estado;
      suyo = b.estado;
    });
  });

  it("V2 en el core: «ampliar» sin novedad no cambia la versión; V1 sí", () => {
    const base = aplicarLectura(lienzoVacio(), lectura({ puntos: ["El silicio es un cristal muy puro"] }), 0, "a").estado;
    const repetida = lectura({ accion: "ampliar", puntos: ["Silicio: un cristal puro"] });
    expect(aplicarLectura(base, repetida, 1000, "b", POLITICA_V2).efecto).toBe("nada");
    expect(aplicarLectura(base, repetida, 1000, "b").efecto).toBe("ampliada");
  });

  it("slide completa: nunca con la política legada; 25 s o 14 s con dos ampliaciones en V2", () => {
    expect(estaCompleta({ creadaEnMs: 0, ampliaciones: 9 }, 999_000)).toBe(false);
    expect(estaCompleta({ creadaEnMs: 0, ampliaciones: 0 }, 24_999, POLITICA_V2)).toBe(false);
    expect(estaCompleta({ creadaEnMs: 0, ampliaciones: 0 }, 25_000, POLITICA_V2)).toBe(true);
    expect(estaCompleta({ creadaEnMs: 0, ampliaciones: 1 }, 14_000, POLITICA_V2)).toBe(false);
    expect(estaCompleta({ creadaEnMs: 0, ampliaciones: 2 }, 14_000, POLITICA_V2)).toBe(true);
  });

  it("decide igual que el motor actual (src/lib/lienzo.ts)", () => {
    const guion = [
      lectura(),
      lectura({ accion: "ampliar", puntos: ["a", "b"] }),
      lecturaRica({ accion: "seguir" }),
      lecturaRica({ accion: "nueva", titulo: "Cómo late", tema: "corazón" }),
      lectura({ accion: "nueva", tema: "Cierre", titulo: "" }),
      lectura({ accion: "ampliar", dato: { valor: "70", etiqueta: "latidos" } }),
    ];
    let nuestro = lienzoVacio();
    let suyo = lib.lienzoVacio();
    guion.forEach((l, i) => {
      const a = aplicarLectura(nuestro, l, i * 6000, `ventana ${i}`);
      const b = lib.aplicarLectura(suyo, l, i * 6000, `ventana ${i}`);
      expect({ estado: a.estado, efecto: a.efecto, pedirRica: a.pedirRica }).toEqual(b);
      nuestro = a.estado;
      suyo = b.estado;
    });
  });
});

describe("slide rica", () => {
  it("solo admite las transiciones del ciclo generar → probar → lista", () => {
    expect(puedePasar("no", "generando")).toBe(true);
    expect(puedePasar("generando", "probando")).toBe(true);
    expect(puedePasar("probando", "lista")).toBe(true);
    expect(puedePasar("no", "lista")).toBe(false);
    expect(puedePasar("generando", "lista")).toBe(false);
  });

  it("lee los avisos del iframe y descarta lo que no lo es", () => {
    expect(leerAvisoSlide({ lg: true, token: tokenDe("s1", "rica", 2), tipo: "listo" })).toEqual({
      id: "s1",
      capa: "rica",
      version: 2,
      tipo: "listo",
      detalle: undefined,
    });
    expect(leerAvisoSlide({ lg: true, token: "s1:rica:x", tipo: "listo" })).toBeNull();
    expect(leerAvisoSlide({ token: "s1:rica:1", tipo: "listo" })).toBeNull();
    expect(leerAvisoSlide("hola")).toBeNull();
    expect(leerAvisoSlide(null)).toBeNull();
  });
});

describe("métricas", () => {
  const m = (ms: number, etapa: Medicion["etapa"] = "director"): Medicion => ({ etapa, ms, en: 0 });
  it("resume por etapa", () => {
    const lista = [m(100), m(300), m(200), m(9999, "artista")];
    expect(resumir(lista, "director")).toEqual({ n: 3, ultimo: 200, promedio: 200, p50: 200, p95: 300 });
    expect(resumir(lista, "prueba").n).toBe(0);
  });
  it("guarda solo las últimas y nunca valores negativos", () => {
    let lista: Medicion[] = [];
    for (let i = 0; i < 10; i++) lista = registrar(lista, m(i - 1), 4);
    expect(lista.map((x) => x.ms)).toEqual([5, 6, 7, 8]);
    expect(registrar([], m(-5))[0].ms).toBe(0);
  });
});

describe("sesión", () => {
  it("genera códigos de sala válidos y sin letras confusas", () => {
    const codigo = nuevoCodigo(() => [8, 9, 10, 11, 12345]);
    expect(codigo).toHaveLength(5);
    expect(codigo).not.toMatch(/[ILO]/);
    expect(CodigoSchema.parse(codigo.toLowerCase())).toBe(codigo);
    expect(CodigoSchema.safeParse("ABCDI").success).toBe(false);
    expect(CodigoSchema.safeParse("ABC").success).toBe(false);
  });
  it("una charla sin versión no es una charla", () => {
    expect(CharlaSchema.safeParse({ sesion: {}, segmentos: [] }).success).toBe(false);
  });
});
