/**
 * Guion del escenario del inicio: tres ideas de una charla cualquiera sobre cómo se
 * trabaja en un producto. Cada una trae la frase que se dice y la slide que el motor
 * escribiría: son las slides de ejemplo del kit, tal cual, corriendo de verdad.
 *
 * Todo lo que se ve sale de `cuadro(t)`: una función pura del reloj de la demostración.
 */
import { RICA_METAFORA, RICA_PROCESO, RICA_PROPORCION } from "@/lib/ejemplos-ricas";
import type { Tipo } from "@/lib/lienzo";

export type Idea = {
  frase: string;
  /** Última palabra que el director necesita oír para entender la idea. */
  entiendeEn: string;
  /** Lo que mostraría la slide base mientras se escribe la interactiva. */
  tema: string;
  tipo: Tipo;
  titulo: string;
  bajada: string;
  html: string;
};

export const IDEAS: Idea[] = [
  {
    frase: "Ningún producto sale de un tirón: primero la idea, después un prototipo, la prueba con gente real y recién ahí el lanzamiento.",
    entiendeEn: "prototipo,",
    tema: "Producto",
    tipo: "proceso",
    titulo: "De la idea al lanzamiento",
    bajada: "Cuatro pasos que se repiten.",
    html: RICA_PROCESO,
  },
  {
    frase: "De cada cuatro personas que prueban el producto, una sola vuelve a la semana siguiente. Ahí está el trabajo.",
    entiendeEn: "una",
    tema: "Retención",
    tipo: "dato",
    titulo: "Una de cada cuatro",
    bajada: "La proporción, a escala humana.",
    html: RICA_PROPORCION,
  },
  {
    frase: "Cada área por separado aporta poco. El valor aparece cuando las partes se conectan entre sí.",
    entiendeEn: "aparece",
    tema: "Equipo",
    tipo: "concepto",
    titulo: "Juntos pesa más",
    bajada: "El valor está en cómo se conectan las partes.",
    html: RICA_METAFORA,
  },
];

/* ---- Tiempos (segundos del reloj de la demostración) ---- */

/** La slide base queda sola un instante antes de que empiece a llegar el código. */
const T_BASE = 0.45;
/** Cuánto tarda en llegar el código completo de la slide (ritmo simulado). */
const T_CODIGO = 3.6;
/** Margen para que la slide final cargue antes de contar el rato de «tocala». */
const T_CARGA = 1;
/** Rato que la slide queda lista para tocarla antes de la idea siguiente. */
const T_TOCAR = 8.5;

const durPalabra = (w: string) => 0.17 + 0.062 * w.length + (/[.:;,]$/.test(w) ? 0.22 : 0);

export type IdeaEnTiempo = Idea & {
  /** Segundo del ciclo en que empieza a decirse. */
  t0: number;
  dur: number;
  /** Segundo (desde t0) en que aparece cada palabra. */
  palabras: { txt: string; en: number }[];
  /** Segundo (desde t0) en que el director entiende la idea y pide la slide. */
  entiende: number;
};

let cursor = 0;
export const GUION: IdeaEnTiempo[] = IDEAS.map((idea) => {
  let t = 0.5;
  let entiende = 0;
  const palabras = idea.frase.split(" ").map((txt) => {
    const p = { txt, en: t };
    t += durPalabra(txt);
    if (txt === idea.entiendeEn) entiende = t;
    return p;
  });
  if (!entiende) entiende = t * 0.5;
  const dur = Math.max(t + 1.5, entiende + T_BASE + T_CODIGO + T_CARGA + T_TOCAR);
  const fila = { ...idea, t0: cursor, dur, palabras, entiende };
  cursor += dur;
  return fila;
});
export const CICLO = cursor;

/**
 * El inicio arranca con la primera frase ya empezada: a los pocos segundos se entiende
 * la idea y aparece la primera slide, sin un rato largo de pantalla vacía.
 */
export const T_INICIO = Math.max(0, GUION[0].entiende - 4.2);

/** Tramo en que suena cada palabra (la puntuación deja un silencio antes de la siguiente). */
const SONIDO = GUION.map((g) =>
  g.palabras.map((p, i) => {
    const sigue = g.palabras[i + 1]?.en ?? p.en + durPalabra(p.txt);
    return { en: p.en, fin: sigue - (/[.:;,]$/.test(p.txt) ? 0.22 : 0.03) };
  }),
);

/**
 * Nivel de la voz simulada (0 a 1) en el segundo `t` del reloj: sube y baja con cada
 * palabra del guion y calla en las pausas. Función pura, la usa la línea de voz.
 */
export function nivelVoz(t: number): number {
  if (t < 0) return 0;
  const tc = t % CICLO;
  let h = GUION.length - 1;
  while (h > 0 && GUION[h].t0 > tc) h--;
  const r = tc - GUION[h].t0;
  for (const s of SONIDO[h]) {
    if (r < s.en) return 0;
    if (r < s.fin) {
      const u = (r - s.en) / (s.fin - s.en);
      return Math.sin(Math.PI * u) ** 0.6 * (0.55 + 0.45 * Math.abs(Math.sin(r * 5.1 + h)));
    }
  }
  return 0;
}

export type Cuadro = {
  /** Idea que se está diciendo y cuántas palabras ya se oyeron. */
  hablando: number;
  palabras: number;
  /** Slide que ocupa el escenario; `vuelta` distingue cada pasada del ciclo. */
  escena: number;
  vuelta: number;
  /** Caracteres del código que ya llegaron; al completarse, la slide se prueba y queda. */
  llegaron: number;
  completa: boolean;
  /** Segundos desde que se entendió la idea de la slide en escena (sin tope). */
  desdeIdea: number;
  /** Todavía se está oyendo la idea siguiente: en escena sigue la anterior. */
  escuchando: boolean;
};

export function cuadro(t: number): Cuadro {
  const vuelta = Math.floor(t / CICLO);
  const tc = t - vuelta * CICLO;
  let h = GUION.length - 1;
  while (h > 0 && GUION[h].t0 > tc) h--;
  const idea = GUION[h];
  const r = tc - idea.t0;
  let palabras = 0;
  while (palabras < idea.palabras.length && idea.palabras[palabras].en <= r) palabras++;

  if (r < idea.entiende) {
    // En escena sigue la slide anterior, ya lista.
    const previa = (h + GUION.length - 1) % GUION.length;
    const p = GUION[previa];
    return {
      hablando: h,
      palabras,
      escena: previa,
      vuelta: h === 0 ? vuelta - 1 : vuelta,
      llegaron: p.html.length,
      completa: true,
      desdeIdea: r + p.dur - p.entiende,
      escuchando: true,
    };
  }
  const avance = Math.min(1, Math.max(0, (r - idea.entiende - T_BASE) / T_CODIGO));
  // El código llega en tandas, como en un stream real.
  const llegaron = Math.floor((avance * idea.html.length) / 48) * 48;
  return {
    hablando: h,
    palabras,
    escena: h,
    vuelta,
    llegaron: avance >= 1 ? idea.html.length : llegaron,
    completa: avance >= 1,
    desdeIdea: r - idea.entiende,
    escuchando: false,
  };
}
