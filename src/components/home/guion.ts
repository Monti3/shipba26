/**
 * Guion de la demostración del inicio: una charla corta sobre por qué vuela un avión.
 * Cada idea trae su frase, lo que el director decidiría y el dibujo que haría el motor,
 * descrito como trazos en una caja de 160 × 90 para poder dibujarlo de a poco.
 */

export type P = [number, number];
export type Tono = "tinta" | "lima" | "menta" | "tenue";
export type Trazo = { pts: P[]; tono: Tono; punteado?: boolean };

export type Idea = {
  frase: string;
  tipo: string;
  titulo: string;
  /** Dos renglones cortos: la idea como la resumiría la slide base. */
  resumen: [string, string];
  trazos: Trazo[];
};

const bez = (a: P, b: P, c: P, d: P, n = 22): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [
      u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
      u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
    ] as P;
  });

const flecha = (a: P, b: P, cabeza = 5): P[] => {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const ala = (s: number): P => [b[0] - cabeza * Math.cos(ang + s), b[1] - cabeza * Math.sin(ang + s)];
  return [a, b, ala(0.5), b, ala(-0.5)];
};

const girar = (pts: P[], grados: number, c: P): P[] => {
  const r = (grados * Math.PI) / 180;
  return pts.map(([x, y]) => {
    const dx = x - c[0];
    const dy = y - c[1];
    return [c[0] + dx * Math.cos(r) - dy * Math.sin(r), c[1] + dx * Math.sin(r) + dy * Math.cos(r)] as P;
  });
};

const ala = (dy = 0): P[] => [
  ...bez([38, 50 + dy], [52, 31 + dy], [98, 31 + dy], [124, 52 + dy]),
  ...bez([124, 52 + dy], [100, 56 + dy], [60, 57 + dy], [38, 50 + dy]),
];

const espiral = (c: P, r0: number, vueltas: number, n = 40): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const a = Math.PI + t * vueltas * 2 * Math.PI;
    const r = r0 * (1 - 0.8 * t);
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a) * 0.8] as P;
  });

const arco = (c: P, r: number, a0: number, a1: number, n = 12): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as P;
  });

export const IDEAS: Idea[] = [
  {
    frase: "El ala desvía el aire hacia abajo, y el aire la empuja hacia arriba.",
    tipo: "Mecanismo",
    titulo: "Sustentación",
    resumen: ["El ala empuja el aire hacia abajo;", "el aire empuja el ala hacia arriba."],
    trazos: [
      { pts: ala(), tono: "tinta" },
      { pts: bez([12, 38], [50, 8], [104, 12], [148, 50]), tono: "menta", punteado: true },
      { pts: bez([12, 62], [52, 68], [104, 68], [148, 70]), tono: "menta", punteado: true },
      { pts: flecha([81, 40], [81, 8]), tono: "lima" },
    ],
  },
  {
    frase: "Arriba del ala el aire va más rápido, y por eso la presión es más baja.",
    tipo: "Comparación",
    titulo: "Presión",
    resumen: ["Arriba, aire rápido y presión baja.", "Abajo, aire lento y presión alta."],
    trazos: [
      { pts: ala(-3), tono: "tinta" },
      { pts: flecha([30, 20], [124, 20]), tono: "menta" },
      { pts: flecha([44, 10], [112, 10]), tono: "menta" },
      { pts: flecha([58, 68], [96, 68]), tono: "menta" },
      { pts: [[134, 15], [146, 15]], tono: "lima" },
      { pts: [[134, 68], [146, 68]], tono: "lima" },
      { pts: [[140, 62], [140, 74]], tono: "lima" },
    ],
  },
  {
    frase: "Si inclinás más el ala, sustenta más; hasta que el flujo se despega.",
    tipo: "Proceso",
    titulo: "Entrada en pérdida",
    resumen: ["Más ángulo, más sustentación.", "Pasado el límite, el flujo se despega."],
    trazos: [
      { pts: [[22, 52], [140, 52]], tono: "tenue", punteado: true },
      { pts: girar(ala(), 17, [81, 50]), tono: "tinta" },
      { pts: arco([81, 50], 50, 180, 197), tono: "lima" },
      { pts: bez([8, 30], [28, 26], [44, 14], [78, 13]), tono: "menta", punteado: true },
      { pts: espiral([116, 30], 15, 1.7), tono: "menta", punteado: true },
      { pts: bez([8, 66], [50, 74], [100, 82], [152, 80]), tono: "menta", punteado: true },
    ],
  },
  {
    frase: "En crucero las cuatro fuerzas se equilibran: sustentación con peso, empuje con resistencia.",
    tipo: "Concepto",
    titulo: "Cuatro fuerzas",
    resumen: ["Sustentación contra peso.", "Empuje contra resistencia."],
    trazos: [
      { pts: arco([80, 45], 4, 0, 360, 16), tono: "tinta" },
      { pts: flecha([80, 36], [80, 8]), tono: "lima" },
      { pts: flecha([80, 54], [80, 82]), tono: "tinta" },
      { pts: flecha([90, 45], [142, 45]), tono: "menta" },
      { pts: flecha([70, 45], [18, 45]), tono: "tinta" },
    ],
  },
];

/* ---- Tiempos: salen del texto, no de la tipografía ---- */

export type Palabra = { txt: string; ini: number; fin: number };
export type IdeaEnTiempo = Idea & {
  /** Segundo del ciclo en que empieza a decirse. */
  t0: number;
  dur: number;
  palabras: Palabra[];
  largoTrazos: number;
};

const durPalabra = (w: string) => 0.2 + 0.07 * w.length;
const PAUSA = 1.5;

/** Cuánto tarda el director en reconocer la idea desde que arranca la frase. */
export const T_DETECTA = 1.1;
/** Cuándo el artista empieza a mandar el dibujo, contado desde la detección. */
export const T_DIBUJA = 2.4;
/** La slide rica queda lista un rato después de cerrar la frase. */
export const T_RICA = 0.9;
/** El bloque de la idea y su reel se cierran apenas termina la frase. */
export const T_CIERRE = 0.4;

const largo = (pts: P[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

let cursor = 0;
export const CINTA: IdeaEnTiempo[] = IDEAS.map((idea) => {
  let t = 0;
  const palabras = idea.frase.split(" ").map((txt) => {
    const p = { txt, ini: t, fin: t + durPalabra(txt) - 0.08 };
    t += durPalabra(txt);
    return p;
  });
  const fila = { ...idea, t0: cursor, dur: t, palabras, largoTrazos: idea.trazos.reduce((s, z) => s + largo(z.pts), 0) };
  cursor += t + PAUSA;
  return fila;
});
/** Largo del ciclo, redondeado a 5 s para que el reloj de la regla cierre prolijo. */
export const CICLO = Math.ceil(cursor / 5) * 5;
