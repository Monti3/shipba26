import { describe, expect, it } from "vitest";
import {
  ALTURA_DE_LA_CARA,
  ASPECTO_REEL,
  avanzarEncuadre,
  centradoDeSlide,
  disposicionReel,
  elegirCara,
  ENCUADRE,
  encuadreInicial,
  FOCO_SIN_CARA,
  focoDeCara,
  hayJuego,
  recorteReel,
  tamanoReel,
} from "./encuadre";
import type { Palabra } from "./segmento";
import { conFinal, conParcial, palabrasDePista, palabrasDeSegmentos, pistaVacia, podarPista, subtituloEn, trocearSubtitulos } from "./subtitulos-reel";

const PC = { ancho: 1280, alto: 720 };
const CELU = { ancho: 720, alto: 1280 };

describe("encuadre del reel", () => {
  it("cámara horizontal: recorte 9:16 de alto completo, sin bandas ni estirar", () => {
    const r = recorteReel(PC, { x: 0.5, y: 0.5 });
    expect(r.alto).toBe(720);
    expect(r.ancho / r.alto).toBeCloseTo(ASPECTO_REEL, 6);
    expect(r.x).toBeCloseTo((1280 - 405) / 2, 6);
    expect(r.y).toBe(0);
  });

  it("sigue a la persona en X y nunca se sale del cuadro", () => {
    expect(recorteReel(PC, { x: 0.3, y: 0.5 }).x).toBeCloseTo(0.3 * 1280 - 202.5, 6);
    expect(recorteReel(PC, { x: 0, y: 0.5 }).x).toBe(0);
    expect(recorteReel(PC, { x: 1, y: 0.5 }).x).toBeCloseTo(1280 - 405, 6);
  });

  it("cámara vertical 9:16: encuadre directo, el foco no mueve nada", () => {
    expect(recorteReel(CELU, { x: 0.1, y: 0.9 })).toEqual({ x: 0, y: 0, ancho: 720, alto: 1280 });
    expect(hayJuego(CELU)).toBe(false);
    expect(hayJuego(PC)).toBe(true);
  });

  it("fuente más alta que 9:16: ancho completo y la cara un poco arriba del centro", () => {
    const fuente = { ancho: 720, alto: 1600 };
    const r = recorteReel(fuente, { x: 0.5, y: 0.5 });
    expect(r.ancho).toBe(720);
    expect(r.alto).toBeCloseTo(1280, 6);
    expect((0.5 * 1600 - r.y) / r.alto).toBeCloseTo(ALTURA_DE_LA_CARA, 6);
    // Sin cara, sesgo hacia arriba: queda más aire abajo que arriba.
    const sin = recorteReel(fuente);
    expect(sin.y).toBeLessThan((1600 - 1280) / 2);
    expect(recorteReel({ ancho: 0, alto: 0 })).toEqual({ x: 0, y: 0, ancho: 0, alto: 0 });
  });

  it("tamaño de salida: 1080×1920 solo si la fuente lo llena y el equipo aguanta", () => {
    expect(tamanoReel(PC)).toEqual({ ancho: 720, alto: 1280 });
    expect(tamanoReel({ ancho: 1920, alto: 1080 })).toEqual({ ancho: 720, alto: 1280 });
    expect(tamanoReel({ ancho: 1080, alto: 1920 })).toEqual({ ancho: 1080, alto: 1920 });
    expect(tamanoReel({ ancho: 1080, alto: 1920 }, true)).toEqual({ ancho: 720, alto: 1280 });
    expect(tamanoReel({ ancho: 3840, alto: 2160 })).toEqual({ ancho: 1080, alto: 1920 });
  });

  it("el temblor del detector no mueve el encuadre (zona muerta)", () => {
    let e = encuadreInicial({ x: 0.5, y: 0.4 });
    for (let i = 0; i < 200; i++) {
      const ruido = (i % 2 ? 1 : -1) * ENCUADRE.zonaMuerta * 0.8;
      e = avanzarEncuadre(e, { x: 0.5 + ruido, y: 0.4 }, 33);
    }
    expect(e.foco.x).toBe(0.5);
  });

  it("si la persona se corre, panea suave: nunca salta y llega", () => {
    let e = encuadreInicial({ x: 0.3, y: 0.4 });
    let pasoMax = 0;
    for (let i = 0; i < 120; i++) {
      // El detector mide 5 veces por segundo; el resto de los cuadros no trae medición.
      const previo = e.foco.x;
      e = avanzarEncuadre(e, i % 6 === 0 ? { x: 0.7, y: 0.4 } : undefined, 33);
      pasoMax = Math.max(pasoMax, Math.abs(e.foco.x - previo));
      expect(e.foco.x).toBeGreaterThanOrEqual(previo);
    }
    expect(pasoMax).toBeLessThan(0.035); // menos de 3,5 % del cuadro por cuadro de video
    expect(e.foco.x).toBeCloseTo(0.7, 2);
  });

  it("sin cara sostiene el encuadre y recién a los 4 s vuelve despacio al centro", () => {
    let e = encuadreInicial({ x: 0.8, y: 0.4 });
    // Sin medición (el detector no contestó) no se sabe nada: no cuenta como «sin cara».
    for (let i = 0; i < 600; i++) e = avanzarEncuadre(e, undefined, 33);
    expect(e.sinCaraMs).toBe(0);
    expect(e.foco.x).toBeCloseTo(0.8, 6);
    for (let i = 0; i < 90; i++) e = avanzarEncuadre(e, null, 33); // ~3 s
    expect(e.foco.x).toBeCloseTo(0.8, 6);
    for (let i = 0; i < 600; i++) e = avanzarEncuadre(e, null, 33);
    expect(e.foco.x).toBeCloseTo(FOCO_SIN_CARA.x, 2);
    // Vuelve la persona: se la sigue de nuevo.
    e = avanzarEncuadre(e, { x: 0.2, y: 0.4 }, 33);
    expect(e.meta.x).toBe(0.2);
    expect(e.sinCaraMs).toBe(0);
  });

  it("entre varias caras sigue a la misma, salvo que otra pase a primer plano", () => {
    const speaker = { x: 0.4, y: 0.3, ancho: 0.2, alto: 0.25 };
    const fondo = { x: 0.8, y: 0.3, ancho: 0.08, alto: 0.1 };
    expect(elegirCara([], null)).toBeNull();
    expect(elegirCara([fondo, speaker], null)).toBe(speaker);
    expect(elegirCara([fondo, speaker], focoDeCara(speaker))).toBe(speaker);
    // Veníamos siguiendo al del fondo, pero el speaker es mucho más grande: gana el speaker.
    expect(elegirCara([fondo, speaker], focoDeCara(fondo))).toBe(speaker);
    const parecida = { x: 0.7, y: 0.3, ancho: 0.22, alto: 0.26 };
    expect(elegirCara([parecida, speaker], focoDeCara(speaker))).toBe(speaker);
  });
});

describe("formatos del reel", () => {
  it("cámara: el speaker ocupa todo y el subtítulo va en la zona segura de abajo", () => {
    const d = disposicionReel({ ancho: 720, alto: 1280 }, "camara");
    expect(d.video).toEqual({ x: 0, y: 0, ancho: 720, alto: 1280 });
    expect(d.slide).toBeNull();
    expect(d.subtituloY).toBeGreaterThan(1280 * 0.6);
    expect(d.subtituloY).toBeLessThan(1280 * 0.8);
  });

  it("educativo: speaker arriba, slide 16:9 entera abajo y un pie; todo encaja sin huecos", () => {
    for (const salida of [{ ancho: 720, alto: 1280 }, { ancho: 1080, alto: 1920 }]) {
      const d = disposicionReel(salida, "educativo");
      expect(d.slide!.ancho).toBe(salida.ancho);
      expect(d.slide!.ancho / d.slide!.alto).toBeCloseTo(16 / 9, 2);
      expect(d.video.y).toBe(0);
      expect(d.slide!.y).toBe(d.video.alto);
      expect(d.pie!.y).toBe(d.slide!.y + d.slide!.alto);
      expect(d.pie!.y + d.pie!.alto).toBe(salida.alto);
      // El subtítulo queda dentro del video, no sobre la slide.
      expect(d.subtituloY).toBeLessThan(d.video.alto - 40);
    }
  });

  it("educativo: el subtítulo va pegado a la divisoria, en el tercio de abajo del video", () => {
    const d = disposicionReel({ ancho: 720, alto: 1280 }, "educativo");
    expect(d.subtituloY).toBeGreaterThan(d.video.alto * 0.85);
    expect(d.video.alto).toBeGreaterThan(d.slide!.alto * 1.5);
    expect(d.pie!.alto).toBeLessThan(80);
  });

  it("educativo: el contenido de la slide se centra en su mitad sin salirse", () => {
    // Slide base: todo arriba (del 8 % al 62 %) → baja un 15 %.
    expect(centradoDeSlide(0.08, 0.62)).toBeCloseTo(0.15, 6);
    // Ocupa todo: no se mueve.
    expect(centradoDeSlide(0, 1)).toBe(0);
    expect(centradoDeSlide(0.05, 0.95)).toBeCloseTo(0, 6);
    // Datos rotos: no se mueve.
    expect(centradoDeSlide(0.7, 0.2)).toBe(0);
    expect(centradoDeSlide(-0.2, 1.4)).toBe(0);
    expect(centradoDeSlide(Number.NaN, 0.5)).toBe(0);
  });

  it("educativo: el speaker se recorta al aspecto de su mitad, siguiendo la cara", () => {
    const d = disposicionReel({ ancho: 720, alto: 1280 }, "educativo");
    const aspecto = d.video.ancho / d.video.alto;
    const pc = recorteReel(PC, { x: 0.3, y: 0.5 }, aspecto);
    expect(pc.alto).toBe(720);
    expect(pc.ancho / pc.alto).toBeCloseTo(aspecto, 6);
    expect(pc.x + pc.ancho / 2).toBeCloseTo(0.3 * 1280, 0);
    // Celular vertical: sobra alto, así que ahora sí hay que ubicar la cara.
    expect(hayJuego(CELU, aspecto)).toBe(true);
    const celu = recorteReel(CELU, { x: 0.5, y: 0.3 }, aspecto);
    expect(celu.ancho).toBe(720);
    expect((0.3 * 1280 - celu.y) / celu.alto).toBeCloseTo(ALTURA_DE_LA_CARA, 6);
  });
});

const p = (w: string, startMs: number, endMs = startMs + 300): Palabra => ({ w, startMs, endMs });
const texto = (ps: Palabra[]) => ps.map((x) => x.w).join(" ");

describe("subtítulos del reel", () => {
  it("fragmentos cortos: corta por cantidad de palabras y de letras", () => {
    const palabras = "hoy vamos a ver cómo una presentación automática se arma sola".split(" ").map((w, i) => p(w, i * 300));
    const f = trocearSubtitulos(palabras);
    expect(f.map((x) => texto(x.palabras))).toEqual(["hoy vamos a ver", "cómo una presentación", "automática se arma", "sola"]);
    for (const x of f) {
      expect(x.palabras.length).toBeLessThanOrEqual(4);
      expect(texto(x.palabras).length).toBeLessThanOrEqual(22);
      expect(x.startMs).toBe(x.palabras[0].startMs);
      expect(x.endMs).toBe(x.palabras[x.palabras.length - 1].endMs);
    }
  });

  it("corta en el fin de oración, en la coma y en las pausas", () => {
    const f = trocearSubtitulos([p("Hola.", 0), p("Esto", 300), p("anda,", 600), p("y", 900), p("bien", 1200), p("después", 3000)]);
    expect(f.map((x) => texto(x.palabras))).toEqual(["Hola.", "Esto anda,", "y bien", "después"]);
  });

  it("agregar palabras al final no reacomoda lo que ya se mostró", () => {
    const palabras = "uno dos tres cuatro cinco seis siete ocho nueve".split(" ").map((w, i) => p(w, i * 300));
    const antes = trocearSubtitulos(palabras.slice(0, 6));
    const despues = trocearSubtitulos(palabras);
    expect(despues.slice(0, antes.length - 1)).toEqual(antes.slice(0, -1));
  });

  it("segmentos sin palabras: los tiempos se reparten por duración y se recorta al tramo del reel", () => {
    const ps = palabrasDeSegmentos([
      { startMs: 0, endMs: 2000, text: "uno dos tres cuatro" },
      { startMs: 5000, endMs: 6000, text: "cinco seis" },
    ]);
    expect(ps.map((x) => [x.w, x.startMs])).toEqual([["uno", 0], ["dos", 500], ["tres", 1000], ["cuatro", 1500], ["cinco", 5000], ["seis", 5500]]);
    expect(texto(palabrasDeSegmentos([{ startMs: 0, endMs: 2000, text: "uno dos tres cuatro" }], 1000, 1500))).toBe("tres");
  });

  it("en cada instante: el fragmento que toca y la palabra que se está diciendo", () => {
    const f = trocearSubtitulos([p("uno", 0), p("dos", 300), p("tres", 600), p("cuatro", 900), p("cinco", 1200), p("seis", 1500)]);
    expect(subtituloEn(f, -1)).toBeNull();
    expect(subtituloEn(f, 0)).toMatchObject({ activa: 0, edadMs: 0 });
    expect(subtituloEn(f, 650)).toMatchObject({ activa: 2 });
    expect(texto(subtituloEn(f, 650)!.fragmento.palabras)).toBe("uno dos tres cuatro");
    // Empieza el siguiente: reemplaza al anterior.
    expect(texto(subtituloEn(f, 1250)!.fragmento.palabras)).toBe("cinco seis");
    // El último queda un rato para leerse y después se va.
    expect(subtituloEn(f, 1800 + 1000)).toMatchObject({ activa: 1 });
    expect(subtituloEn(f, 1800 + 1200)).toBeNull();
  });

  it("en vivo: las palabras del parcial aparecen cuando llegan y conservan su tiempo", () => {
    let pista = pistaVacia();
    pista = conParcial(pista, "hola", 1000);
    pista = conParcial(pista, "hola cómo", 1300);
    pista = conParcial(pista, "hola como están", 1650); // el reconocimiento corrige «cómo»
    expect(pista.provisorias.map((x) => [x.w, x.startMs])).toEqual([["hola", 1000], ["como", 1300], ["están", 1650]]);
    // Cada palabra dura hasta la siguiente.
    expect(pista.provisorias[0].endMs).toBe(1300);
    // «…» (tramo en camino al servidor) no es texto.
    expect(conParcial(pista, "…", 1700)).toBe(pista);
    // La frase final corrige el texto y hereda los tiempos ya mostrados.
    pista = conFinal(pista, { text: "Hola, ¿cómo están?", startMs: 0, endMs: 1700 }, 1700);
    expect(pista.provisorias).toEqual([]);
    expect(pista.firmes.map((x) => [x.w, x.startMs])).toEqual([["Hola,", 1000], ["¿cómo", 1300], ["están?", 1650]]);
  });

  it("en vivo: varias palabras nuevas juntas se reparten hacia atrás, en orden", () => {
    const pista = conParcial(conParcial(pistaVacia(), "uno", 1000), "uno dos tres cuatro", 2000);
    const t = pista.provisorias.map((x) => x.startMs);
    expect(t[3]).toBe(2000);
    expect(t).toEqual([...t].sort((a, b) => a - b));
    expect(new Set(t).size).toBe(4);
    expect(t[1]).toBeGreaterThan(1000);
  });

  it("en vivo: el reconocedor «compromete» el principio y el resto sigue como parcial", () => {
    let pista = pistaVacia();
    "uno dos tres cuatro cinco".split(" ").forEach((_, i, todas) => (pista = conParcial(pista, todas.slice(0, i + 1).join(" "), 1000 + i * 300)));
    pista = conFinal(pista, { text: "uno dos tres", startMs: 0, endMs: 900 }, 2300);
    expect(texto(pista.firmes)).toBe("uno dos tres");
    expect(pista.provisorias.map((x) => [x.w, x.startMs])).toEqual([["cuatro", 1900], ["cinco", 2200]]);
    pista = conParcial(pista, "cuatro cinco seis", 2500);
    expect(palabrasDePista(pista).map((x) => x.startMs)).toEqual([1000, 1300, 1600, 1900, 2200, 2500]);
  });

  it("frase que llega de golpe (servidor): se reproduce desde ahora con su propio ritmo, en fila", () => {
    let pista = conFinal(pistaVacia(), { text: "uno dos tres cuatro", startMs: 10000, endMs: 12000 }, 15000);
    expect(pista.firmes.map((x) => x.startMs)).toEqual([15000, 15500, 16000, 16500]);
    // Otra llega antes de que termine la anterior: espera su turno, no se pisan.
    pista = conFinal(pista, { text: "cinco seis", startMs: 12000, endMs: 13000 }, 15200);
    expect(pista.firmes[4].startMs).toBe(17000);
    // Un tramo con mucho silencio no se estira: como mucho medio segundo por palabra.
    const lento = conFinal(pistaVacia(), { text: "uno dos", startMs: 0, endMs: 10000 }, 0);
    expect(lento.firmes[1].startMs).toBe(520);
    // Frase vacía: nada.
    expect(conFinal(pista, { text: " ", startMs: 0, endMs: 1 }, 0)).toBe(pista);
  });

  it("parcial vacío descarta lo provisorio; la poda suelta lo viejo sin tocar lo reciente", () => {
    const con = conParcial(pistaVacia(), "hola", 0);
    expect(conParcial(con, "", 100).provisorias).toEqual([]);
    let pista = pistaVacia();
    for (let i = 0; i < 40; i++) pista = conFinal(pista, { text: `frase número ${i}.`, startMs: 0, endMs: 900 }, i * 2000);
    const podada = podarPista(pista, 80000);
    expect(podada.firmes.length).toBeLessThan(pista.firmes.length);
    expect(podada.firmes[0].startMs).toBeGreaterThan(80000 - 20000 - 2500);
    const recientes = (ps: Palabra[]) => ps.filter((x) => x.startMs > 62000);
    expect(trocearSubtitulos(recientes(podada.firmes))).toEqual(trocearSubtitulos(recientes(pista.firmes)));
  });
});
