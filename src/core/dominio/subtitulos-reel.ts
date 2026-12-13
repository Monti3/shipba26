import { palabrasDe, type Palabra } from "./segmento";

/**
 * Subtítulos quemados en el reel. Reglas puras: de palabras con tiempos salen fragmentos
 * cortos (3–5 palabras) y, para cada instante, qué fragmento se ve y qué palabra se resalta.
 *
 * El reel se graba EN VIVO (una sola pasada), así que los tiempos son los del momento en que
 * el texto existe: con reconocimiento del navegador las palabras llegan como parciales a los
 * ~300 ms de dichas; por servidor llegan por tramos, tarde, y se reproducen a su propio ritmo
 * desde que llegan. `PistaSub` lleva esa línea de tiempo.
 */

export type FragmentoSub = { startMs: number; endMs: number; palabras: Palabra[] };

export type OpcionesTroceo = {
  maxPalabras: number;
  /** Largo máximo del fragmento en letras (con espacios): lo que entra en un renglón grande. */
  maxLetras: number;
  /** Un silencio más largo que esto corta el fragmento. */
  pausaMs: number;
};

export const TROCEO: OpcionesTroceo = { maxPalabras: 4, maxLetras: 22, pausaMs: 650 };

const cierraOracion = (w: string) => /[.?!…]["»”]?$/.test(w);
const cierraInciso = (w: string) => /[,;:]$/.test(w);

/**
 * Parte las palabras en fragmentos de lectura rápida. Corta: al final de una oración, en una
 * pausa, al llegar al máximo de palabras o de letras, y en una coma si el fragmento ya tiene
 * cuerpo. Es voraz de izquierda a derecha: agregar palabras al final no cambia los fragmentos
 * ya cerrados (en vivo, lo que ya se mostró no se reacomoda).
 */
export function trocearSubtitulos(palabras: Palabra[], opciones: Partial<OpcionesTroceo> = {}): FragmentoSub[] {
  const o = { ...TROCEO, ...opciones };
  const fragmentos: FragmentoSub[] = [];
  let actual: Palabra[] = [];
  let letras = 0;
  const cerrar = () => {
    if (actual.length === 0) return;
    fragmentos.push({ startMs: actual[0].startMs, endMs: actual[actual.length - 1].endMs, palabras: actual });
    actual = [];
    letras = 0;
  };
  for (const p of palabras) {
    if (!p.w) continue;
    const previa = actual[actual.length - 1];
    if (previa) {
      const pausa = p.startMs - previa.endMs > o.pausaMs;
      const noEntra = letras + 1 + p.w.length > o.maxLetras;
      if (pausa || noEntra || actual.length >= o.maxPalabras) cerrar();
    }
    actual.push(p);
    letras += (letras ? 1 : 0) + p.w.length;
    if (cierraOracion(p.w) || (cierraInciso(p.w) && actual.length >= 2)) cerrar();
  }
  cerrar();
  return fragmentos;
}

/** Palabras (con tiempos) de los segmentos que tocan el tramo [desdeMs, hastaMs). Sin palabras propias, se reparten por duración. */
export function palabrasDeSegmentos(
  segmentos: { startMs: number; endMs: number; text: string; words?: Palabra[] }[],
  desdeMs = -Infinity,
  hastaMs = Infinity,
): Palabra[] {
  return segmentos
    .flatMap((s) => palabrasDe({ id: "", sessionId: "", final: true, ...s }))
    .filter((p) => p.endMs > desdeMs && p.startMs < hastaMs)
    .sort((a, b) => a.startMs - b.startMs);
}

export type SubtituloVisible = {
  fragmento: FragmentoSub;
  /** Índice de la palabra que se está diciendo (la última ya empezada). */
  activa: number;
  /** Milisegundos desde que apareció el fragmento (para la entrada). */
  edadMs: number;
};

/**
 * Qué se ve en el instante `tMs`. El fragmento queda en pantalla hasta que empieza el
 * siguiente o hasta `colaMs` después de su última palabra (para que se llegue a leer).
 * Las palabras que todavía no empezaron no cuentan como dichas.
 */
export function subtituloEn(fragmentos: FragmentoSub[], tMs: number, colaMs = 1100): SubtituloVisible | null {
  // Los fragmentos vienen en orden: se busca desde el final (en vivo, siempre es de los últimos).
  for (let i = fragmentos.length - 1; i >= 0; i--) {
    const f = fragmentos[i];
    if (f.startMs > tMs) continue;
    if (tMs > f.endMs + colaMs) return null;
    let activa = 0;
    for (let j = 0; j < f.palabras.length; j++) if (f.palabras[j].startMs <= tMs) activa = j;
    return { fragmento: f, activa, edadMs: tMs - f.startMs };
  }
  return null;
}

/* ------------------------- línea de tiempo en vivo ------------------------- */

export type PistaSub = {
  /** Palabras confirmadas (frases finales), con el tiempo en que se muestran. */
  firmes: Palabra[];
  /** Palabras del parcial en curso: pueden cambiar hasta que llegue el final. */
  provisorias: Palabra[];
};

export const pistaVacia = (): PistaSub => ({ firmes: [], provisorias: [] });

/** Ritmo de habla supuesto cuando no hay tiempos: ~3 palabras por segundo. */
const MS_POR_PALABRA = 330;
/** Lo que dura en pantalla la última palabra hasta que llegue la siguiente. */
const MS_ULTIMA = 420;

const separar = (texto: string) => texto.trim().split(/\s+/).filter(Boolean);
const finDe = (ps: Palabra[]) => (ps.length ? ps[ps.length - 1].endMs : -Infinity);

/** Cada palabra termina donde empieza la siguiente; la última dura `MS_ULTIMA`. */
function encadenar(ps: Palabra[]): Palabra[] {
  return ps.map((p, i) => ({ ...p, endMs: i + 1 < ps.length ? Math.max(p.startMs, ps[i + 1].startMs) : p.startMs + MS_ULTIMA }));
}

/**
 * Llegó un parcial (el texto todavía no confirmado, completo). Las palabras que ya estaban
 * conservan su tiempo aunque el reconocimiento las corrija; las nuevas se marcan «ahora». Si
 * llegan varias juntas, se reparten hacia atrás al ritmo de habla (se dijeron una tras otra).
 */
export function conParcial(pista: PistaSub, texto: string, ahoraMs: number): PistaSub {
  // «…» es el aviso de «tramo en camino» del servidor: no es texto.
  if (texto.trim() === "…") return pista;
  const palabras = separar(texto);
  if (palabras.length === 0) return pista.provisorias.length ? { ...pista, provisorias: [] } : pista;
  const previas = pista.provisorias;
  const nuevas = palabras.length - previas.length;
  const ultima = previas[previas.length - 1] ?? pista.firmes[pista.firmes.length - 1];
  const piso = ultima ? ultima.startMs : -Infinity;
  const provisorias = palabras.map((w, i) => {
    if (i < previas.length) return { ...previas[i], w };
    const j = i - previas.length;
    const startMs = Math.max(ahoraMs - (nuevas - 1 - j) * MS_POR_PALABRA, piso + 60 * (j + 1));
    return { w, startMs, endMs: startMs + MS_ULTIMA };
  });
  return { ...pista, provisorias: encadenar(provisorias) };
}

/**
 * Llegó una frase final. Si venía en parciales, hereda sus tiempos (ya se mostró: solo se
 * corrige el texto). Si llega de golpe (servidor, tramos), se reproduce desde ahora con el
 * ritmo de sus propias palabras: los tiempos del segmento dan la cadencia, no el momento.
 */
export function conFinal(
  pista: PistaSub,
  segmento: { text: string; startMs: number; endMs: number; words?: Palabra[] },
  ahoraMs: number,
): PistaSub {
  const propias = palabrasDe({ id: "", sessionId: "", final: true, ...segmento });
  if (propias.length === 0) return pista;
  const previas = pista.provisorias;
  let firmes: Palabra[];
  if (previas.length > 0) {
    let ultimo = previas[Math.min(previas.length, propias.length) - 1].startMs;
    firmes = propias.map((p, i) => {
      if (i < previas.length) return { w: p.w, startMs: previas[i].startMs, endMs: previas[i].endMs };
      // Palabras que el parcial no llegó a mostrar: van «ahora», una tras otra.
      ultimo = Math.max(ultimo + 60, Math.min(ahoraMs, ultimo + MS_POR_PALABRA));
      return { w: p.w, startMs: ultimo, endMs: ultimo + MS_ULTIMA };
    });
    firmes = encadenar(firmes);
  } else {
    // Ritmo propio, pero sin los silencios largos: como mucho medio segundo por palabra.
    const dur = segmento.endMs - segmento.startMs;
    const escala = dur > 0 ? Math.min(1, (propias.length * 520) / dur) : 0;
    const inicio = Math.max(ahoraMs, finDe(pista.firmes));
    firmes = propias.map((p, i) => {
      const startMs = escala ? inicio + (p.startMs - segmento.startMs) * escala : inicio + i * MS_POR_PALABRA;
      const endMs = escala ? inicio + (p.endMs - segmento.startMs) * escala : startMs + MS_POR_PALABRA;
      return { w: p.w, startMs, endMs: Math.max(startMs + 1, endMs) };
    });
  }
  return { firmes: [...pista.firmes, ...firmes], provisorias: encadenar(previas.slice(propias.length)) };
}

/** Todas las palabras de la pista, en orden. */
export const palabrasDePista = (pista: PistaSub): Palabra[] => [...pista.firmes, ...pista.provisorias];

/**
 * Suelta lo viejo para que la pista no crezca toda la charla. Se corta en una pausa (ahí el
 * troceo arranca de cero igual), así los fragmentos que siguen no cambian.
 */
export function podarPista(pista: PistaSub, ahoraMs: number, guardarMs = 20000, pausaMs = TROCEO.pausaMs): PistaSub {
  const f = pista.firmes;
  let corte = 0;
  for (let i = 1; i < f.length; i++) {
    if (f[i].startMs > ahoraMs - guardarMs) break;
    if (f[i].startMs - f[i - 1].endMs > pausaMs || cierraOracion(f[i - 1].w)) corte = i;
  }
  return corte ? { ...pista, firmes: f.slice(corte) } : pista;
}
