import type { EstadoLienzo, Lectura, Slide } from "./lienzo";

/** Segundos que una slide se queda como mínimo, aunque el speaker hable rápido. */
const MINIMO_S = 14;
/** Si ya hay una interactiva en camino o recién llegada, hay que darle tiempo a verse. */
const MINIMO_CON_RICA_S = 20;
/** Un cambio de tema verdadero puede esperar menos. */
const MINIMO_OTRO_TEMA_S = 9;
/** Desde acá lo que sigue pide otra slide. */
const COMPLETA_S = 30;

const segundos = (s: Slide, tMs: number) => (tMs - s.creadaEnMs) / 1000;

/** Si ya se puede pasar a otra slide. Antes de eso, lo nuevo se suma a la que está. */
export function puedeAvanzar(s: Slide, tMs: number, otroTema = false): boolean {
  const conRica = s.rica.estado !== "no" && s.rica.estado !== "fallo";
  return segundos(s, tMs) >= (otroTema ? MINIMO_OTRO_TEMA_S : conRica ? MINIMO_CON_RICA_S : MINIMO_S);
}

export function estaCompleta(s: Slide, tMs: number, maximoPuntos: number): boolean {
  return segundos(s, tMs) >= COMPLETA_S || (s.puntos.length >= maximoPuntos && puedeAvanzar(s, tMs));
}

/**
 * Hablando rápido, una idea nueva no echa a la slide que recién apareció: se suma a ella.
 * Se aplica a cada lectura antes de tocar el lienzo.
 */
export function conRitmo(estado: EstadoLienzo, l: Lectura, tMs: number): Lectura {
  const actual = estado.actual ? estado.slides[estado.actual] : null;
  if (!actual || l.accion !== "nueva") return l;
  const otroTema = l.tema.trim().toLowerCase() !== actual.tema.toLowerCase();
  if (puedeAvanzar(actual, tMs, otroTema)) return l;
  const puntos = l.puntos.length ? l.puntos : [l.titulo];
  return {
    ...l,
    accion: "ampliar",
    puntos: l.dato ? [`${l.dato.valor} ${l.dato.etiqueta}`, ...puntos] : puntos,
    dato: null,
  };
}
