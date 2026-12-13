import { describe, expect, it } from "vitest";
import {
  actualizarRica,
  aplicarLectura,
  CONFIANZA_MINIMA,
  esElegibleParaRica,
  LecturaSchema,
  lienzoVacio,
  posiciones,
  resumenParaIA,
  SLIDE_H,
  SLIDE_W,
  VENTANAS_SEGUIDAS,
  type EstadoLienzo,
  type Lectura,
} from "@/lib/lienzo";
import { POLITICA_V2, type PoliticaLienzo } from "@/core/dominio/politica";

const lectura = (cambios: Partial<Lectura> = {}): Lectura => ({
  tema: "Motores",
  tipo: "mecanismo",
  accion: "nueva",
  titulo: "Cómo gira",
  idea: "El campo arrastra al rotor",
  puntos: ["uno", "dos"],
  dato: null,
  visual_rico: false,
  visual_idea: null,
  confianza: 0.9,
  ...cambios,
});

/** Aplica varias lecturas seguidas y devuelve el último resultado. */
function aplicar(lecturas: Lectura[], desde: EstadoLienzo = lienzoVacio(), politica?: PoliticaLienzo) {
  let r = { estado: desde, efecto: "nada" as string, pedirRica: null as string | null };
  lecturas.forEach((l, i) => (r = aplicarLectura(r.estado, l, (i + 1) * 1000, `ventana ${i + 1}`, politica)));
  return r;
}
const aplicarV2 = (lecturas: Lectura[]) => aplicar(lecturas, lienzoVacio(), POLITICA_V2);

describe("LecturaSchema", () => {
  it("recorta los puntos de más en vez de descartar la lectura", () => {
    const l = LecturaSchema.parse(lectura({ puntos: ["1", "2", "3", "4", "5", "6"] }));
    expect(l.puntos).toEqual(["1", "2", "3", "4"]);
  });

  it("rechaza tipos, acciones y confianzas fuera de contrato", () => {
    expect(LecturaSchema.safeParse({ ...lectura(), tipo: "chiste" }).success).toBe(false);
    expect(LecturaSchema.safeParse({ ...lectura(), accion: "borrar" }).success).toBe(false);
    expect(LecturaSchema.safeParse(lectura({ confianza: 1.2 })).success).toBe(false);
  });
});

describe("esElegibleParaRica", () => {
  it("pide visual rico, tipo que lo admite y confianza suficiente: las tres", () => {
    expect(esElegibleParaRica(lectura({ visual_rico: true }))).toBe(true);
    expect(esElegibleParaRica(lectura({ visual_rico: false }))).toBe(false);
    expect(esElegibleParaRica(lectura({ visual_rico: true, tipo: "historia" }))).toBe(false);
    expect(esElegibleParaRica(lectura({ visual_rico: true, tipo: "opinion" }))).toBe(false);
    expect(esElegibleParaRica(lectura({ visual_rico: true, confianza: CONFIANZA_MINIMA - 0.01 }))).toBe(false);
    expect(esElegibleParaRica(lectura({ visual_rico: true, confianza: CONFIANZA_MINIMA }))).toBe(true);
  });
});

describe("aplicarLectura", () => {
  it("la primera lectura siempre crea una slide, aunque diga «seguir»", () => {
    const r = aplicarLectura(lienzoVacio(), lectura({ accion: "seguir" }), 500, "hola");
    expect(r.efecto).toBe("nueva");
    expect(r.estado.orden).toEqual(["s1"]);
    expect(r.estado.actual).toBe("s1");
    expect(r.estado.slides.s1).toMatchObject({ titulo: "Cómo gira", versionBase: 1, transcripcion: "hola", creadaEnMs: 500 });
    expect(r.estado.slides.s1.rica).toMatchObject({ estado: "no", html: null, intentos: 0 });
  });

  it("«seguir» no cambia nada visible", () => {
    const r = aplicar([lectura(), lectura({ accion: "seguir", titulo: "Otro título", puntos: ["x"] })]);
    expect(r.efecto).toBe("nada");
    expect(r.estado.orden).toHaveLength(1);
    expect(r.estado.slides.s1).toMatchObject({ titulo: "Cómo gira", puntos: ["uno", "dos"], versionBase: 1, ampliaciones: 0 });
  });

  it("«ampliar» hace crecer la slide actual sin reemplazarla (V1, política legada)", () => {
    const r = aplicar([lectura(), lectura({ accion: "ampliar", titulo: "  ", idea: "", puntos: ["a", "b", "c"], dato: { valor: "3×", etiqueta: "torque" } })]);
    expect(r.efecto).toBe("ampliada");
    expect(r.estado.orden).toEqual(["s1"]);
    // Título e idea vacíos no pisan lo que ya había.
    expect(r.estado.slides.s1).toMatchObject({
      titulo: "Cómo gira",
      idea: "El campo arrastra al rotor",
      puntos: ["a", "b", "c"],
      dato: { valor: "3×", etiqueta: "torque" },
      versionBase: 2,
      ampliaciones: 1,
      actualizadaEnMs: 2000,
    });
  });

  it("V1: «ampliar» con lo mismo en otras palabras sigue reescribiendo (comportamiento legado)", () => {
    const base = lectura({ puntos: ["El silicio es un cristal muy puro"] });
    const r = aplicar([base, lectura({ accion: "ampliar", titulo: "Otro", puntos: ["Silicio: un cristal puro"] })]);
    expect(r.efecto).toBe("ampliada");
    expect(r.estado.slides.s1).toMatchObject({ titulo: "Otro", puntos: ["Silicio: un cristal puro"] });
  });

  it("V2 (Mateo): «ampliar» suma lo nuevo al final y no reescribe lo que ya se lee", () => {
    const r = aplicarV2([lectura(), lectura({ accion: "ampliar", titulo: "Otro título", idea: "Otra idea", puntos: ["uno", "tres"], dato: { valor: "3×", etiqueta: "torque" } })]);
    expect(r.efecto).toBe("ampliada");
    expect(r.estado.orden).toEqual(["s1"]);
    expect(r.estado.slides.s1).toMatchObject({
      titulo: "Cómo gira",
      idea: "El campo arrastra al rotor",
      puntos: ["uno", "dos", "tres"],
      dato: { valor: "3×", etiqueta: "torque" },
      versionBase: 2,
      ampliaciones: 1,
      actualizadaEnMs: 2000,
    });
  });

  it("V2 (Mateo): «ampliar» con lo mismo en otras palabras no toca la pantalla", () => {
    const base = lectura({ puntos: ["El silicio es un cristal muy puro"] });
    const r = aplicarV2([base, lectura({ accion: "ampliar", titulo: "Otro", puntos: ["Silicio: un cristal puro"] })]);
    expect(r.efecto).toBe("nada");
    expect(r.estado.slides.s1).toMatchObject({ titulo: "Cómo gira", versionBase: 1, ampliaciones: 0 });
  });

  it("V2 (Mateo): una slide nueva no arrastra puntos de las anteriores; V1 sí", () => {
    const guion = [
      lectura({ idea: "Feynman anticipó que se podrían manipular átomos uno a uno", puntos: [] }),
      lectura({ titulo: "Microchip", puntos: ["Feynman predijo manipular átomos uno a uno", "El chip está adentro del plástico"] }),
    ];
    expect(aplicarV2(guion).estado.slides.s2.puntos).toEqual(["El chip está adentro del plástico"]);
    expect(aplicar(guion).estado.slides.s2.puntos).toHaveLength(2);
  });

  it("V2: el tipo no salta de un dibujo a otro; V1 sigue al director", () => {
    const guion = [lectura({ tipo: "mecanismo" }), lectura({ accion: "seguir", tipo: "proceso" })];
    expect(aplicarV2(guion).estado.slides.s1.tipo).toBe("mecanismo");
    expect(aplicar(guion).estado.slides.s1.tipo).toBe("proceso");
  });

  it("«nueva» agrega una slide, la deja como actual y no repite ids", () => {
    const r = aplicar([lectura(), lectura({ titulo: "Segunda" }), lectura({ titulo: "Tercera", tema: "Otra cosa" })]);
    expect(r.estado.orden).toEqual(["s1", "s2", "s3"]);
    expect(r.estado.actual).toBe("s3");
    expect(r.estado.temas).toEqual(["Motores", "Otra cosa"]);
  });

  it("unifica temas que solo difieren en mayúsculas o espacios, y pone uno por defecto", () => {
    const r = aplicar([lectura(), lectura({ tema: "  motores " }), lectura({ tema: "   " })]);
    expect(r.estado.temas).toEqual(["Motores", "Charla"]);
    expect(r.estado.slides.s2.tema).toBe("Motores");
  });

  it("un título vacío no deja la slide sin nombre", () => {
    expect(aplicar([lectura({ titulo: " " })]).estado.slides.s1.titulo).toBe("Idea");
  });

  it("no muta el estado anterior", () => {
    const antes = aplicar([lectura()]).estado;
    const copia = structuredClone(antes);
    aplicarLectura(antes, lectura({ accion: "ampliar", puntos: ["nuevo"] }), 9000, "más");
    aplicarLectura(antes, lectura({ titulo: "Otra" }), 9000, "más");
    expect(antes).toEqual(copia);
  });

  describe("slide rica", () => {
    it(`se pide cuando la explicación rica se sostiene ${VENTANAS_SEGUIDAS} lectura(s)`, () => {
      const r = aplicar(Array.from({ length: VENTANAS_SEGUIDAS }, (_, i) => lectura({ visual_rico: true, accion: i ? "seguir" : "nueva" })));
      expect(r.pedirRica).toBe("s1");
      expect(r.estado.slides.s1.racha).toBe(VENTANAS_SEGUIDAS);
    });

    it("no se pide sin visual rico, con confianza baja ni con un tipo que no la admite", () => {
      expect(aplicar([lectura()]).pedirRica).toBeNull();
      expect(aplicar([lectura({ visual_rico: true, confianza: 0.3 })]).pedirRica).toBeNull();
      expect(aplicar([lectura({ visual_rico: true, tipo: "historia" })]).pedirRica).toBeNull();
    });

    it("no se vuelve a pedir si ya está en marcha o falló", () => {
      const primera = aplicar([lectura({ visual_rico: true })]);
      for (const estado of ["generando", "probando", "lista", "fallo"] as const) {
        const conRica = actualizarRica(primera.estado, "s1", { estado });
        expect(aplicarLectura(conRica, lectura({ accion: "seguir", visual_rico: true }), 5000, "v").pedirRica).toBeNull();
      }
    });

    it("la racha sigue si la explicación se sostiene aunque una lectura dude, y se corta si cambia de tipo", () => {
      const sostenida = aplicar([lectura({ visual_rico: true }), lectura({ accion: "seguir", visual_rico: false })]);
      expect(sostenida.estado.slides.s1.racha).toBe(2);
      const cortada = aplicar([lectura({ visual_rico: true }), lectura({ accion: "seguir", tipo: "opinion" })]);
      expect(cortada.estado.slides.s1.racha).toBe(0);
    });

    it("la racha pasa a la slide siguiente solo si sigue en el mismo tema", () => {
      const mismoTema = aplicar([lectura({ visual_rico: true }), lectura({ titulo: "Sigue", visual_rico: false })]);
      expect(mismoTema.estado.slides.s2.racha).toBe(2);
      const otroTema = aplicar([lectura({ visual_rico: true }), lectura({ titulo: "Cambio", tema: "Ventas", visual_rico: false })]);
      expect(otroTema.estado.slides.s2.racha).toBe(0);
    });

    it("guarda la idea visual más reciente y conserva la anterior si la nueva viene vacía", () => {
      const r = aplicar([lectura({ visual_idea: "un rotor girando" }), lectura({ accion: "seguir", visual_idea: null })]);
      expect(r.estado.slides.s1.rica.visualIdea).toBe("un rotor girando");
      const r2 = aplicar([lectura({ visual_idea: "a" }), lectura({ accion: "seguir", visual_idea: "b" })]);
      expect(r2.estado.slides.s1.rica.visualIdea).toBe("b");
    });
  });

  describe("transcripción acumulada", () => {
    const seguir = lectura({ accion: "seguir" });

    it("une ventanas solapadas sin repetir texto", () => {
      const inicial = aplicarLectura(lienzoVacio(), lectura(), 0, "uno dos tres");
      const r = aplicarLectura(inicial.estado, seguir, 1000, "uno dos tres cuatro cinco");
      expect(r.estado.slides.s1.transcripcion).toBe("uno dos tres cuatro cinco");
    });

    it("si no se solapan, las concatena, y nunca pasa de 4000 caracteres", () => {
      const inicial = aplicarLectura(lienzoVacio(), lectura(), 0, "primera parte");
      const r = aplicarLectura(inicial.estado, seguir, 1000, "segunda parte");
      expect(r.estado.slides.s1.transcripcion).toBe("primera parte segunda parte");
      const largo = aplicarLectura(r.estado, seguir, 2000, "x".repeat(9000));
      expect(largo.estado.slides.s1.transcripcion.length).toBe(4000);
    });
  });
});

describe("actualizarRica", () => {
  it("cambia solo la parte rica de esa slide y devuelve otro objeto", () => {
    const antes = aplicar([lectura(), lectura({ titulo: "Dos" })]).estado;
    const despues = actualizarRica(antes, "s1", { estado: "lista", html: "<b>hola</b>" });
    expect(despues).not.toBe(antes);
    expect(despues.slides.s1.rica).toMatchObject({ estado: "lista", html: "<b>hola</b>", intentos: 0 });
    expect(despues.slides.s2).toBe(antes.slides.s2);
    expect(antes.slides.s1.rica.estado).toBe("no");
  });

  it("con un id que no existe devuelve el mismo estado", () => {
    const antes = aplicar([lectura()]).estado;
    expect(actualizarRica(antes, "no-existe", { estado: "lista" })).toBe(antes);
  });
});

describe("posiciones", () => {
  it("cada tema es una fila y las slides avanzan hacia la derecha, sin encimarse", () => {
    const { estado } = aplicar([
      lectura(),
      lectura({ titulo: "B" }),
      lectura({ titulo: "C", tema: "Ventas" }),
      lectura({ titulo: "D" }),
    ]);
    const p = posiciones(estado);
    expect(p.s1).toEqual({ x: 0, y: 0 });
    expect(p.s2.y).toBe(0);
    expect(p.s2.x).toBeGreaterThanOrEqual(SLIDE_W);
    expect(p.s3.x).toBe(0);
    expect(p.s3.y).toBeGreaterThanOrEqual(SLIDE_H);
    expect(p.s4).toEqual({ x: 2 * p.s2.x, y: 0 });
    expect(new Set(Object.values(p).map((q) => `${q.x},${q.y}`)).size).toBe(4);
  });

  it("es estable: agregar una slide no mueve las anteriores", () => {
    const antes = aplicar([lectura(), lectura({ titulo: "B", tema: "Ventas" })]);
    const despues = aplicarLectura(antes.estado, lectura({ titulo: "C" }), 9000, "v");
    const p1 = posiciones(antes.estado);
    const p2 = posiciones(despues.estado);
    expect(p2.s1).toEqual(p1.s1);
    expect(p2.s2).toEqual(p1.s2);
  });
});

describe("resumenParaIA", () => {
  it("con el lienzo vacío no inventa una slide actual (V1: el resumen de siempre)", () => {
    expect(resumenParaIA(lienzoVacio(), 0)).toEqual({ temas: [], slides: [], actual: null });
  });

  it("V1 no manda indicaciones ni «completa»", () => {
    const { estado } = aplicar([lectura()]);
    const r = resumenParaIA(estado, 27_000) as Record<string, unknown> & { actual: Record<string, unknown> };
    expect(r.indicaciones).toBeUndefined();
    expect(r.ya_mostrado).toBeUndefined();
    expect(r.actual.completa).toBeUndefined();
  });

  it("V2 (Mateo): avisa que la slide está completa para que la charla avance", () => {
    const { estado } = aplicar([lectura()]);
    expect(resumenParaIA(lienzoVacio(), 0, POLITICA_V2)).toMatchObject({ temas: [], slides: [], actual: null, ya_mostrado: [] });
    expect(resumenParaIA(estado, 10_000, POLITICA_V2).actual?.completa).toBe(false);
    expect(resumenParaIA(estado, 27_000, POLITICA_V2).actual?.completa).toBe(true);
    expect(resumenParaIA(estado, 27_000, POLITICA_V2).indicaciones?.[0]).toContain("COMPLETA");
  });

  it("V2: completa a los 14 s si ya creció dos veces", () => {
    const { estado } = aplicarV2([
      lectura(),
      lectura({ accion: "ampliar", puntos: ["tres"] }),
      lectura({ accion: "ampliar", puntos: ["cuatro"] }),
    ]);
    expect(estado.slides.s1.ampliaciones).toBe(2);
    // Creada en t = 1 s: a los 14 s de pantalla (t = 15 s) ya está completa.
    expect(resumenParaIA(estado, 14_000, POLITICA_V2).actual?.completa).toBe(false);
    expect(resumenParaIA(estado, 15_000, POLITICA_V2).actual?.completa).toBe(true);
  });

  it("manda solo las últimas 12 slides y el detalle de la actual", () => {
    const { estado } = aplicar(Array.from({ length: 15 }, (_, i) => lectura({ titulo: `T${i + 1}`, visual_rico: i === 14 })));
    const r = resumenParaIA(estado, 20_000);
    expect(r.slides).toHaveLength(12);
    expect(r.slides[0].id).toBe("s4");
    expect(r.actual).toMatchObject({
      id: "s15",
      titulo: "T15",
      tiene_visual_rico: false,
      ya_pidio_visual_rico: true,
      segundos_en_pantalla: 5,
      veces_ampliada: 0,
    });
    // No viaja el HTML ni la transcripción: el resumen tiene que ser chico.
    expect(JSON.stringify(r)).not.toContain("ventana");
  });
});
