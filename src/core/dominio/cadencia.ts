import { cierraFrase, type Segmento } from "./segmento";

/** Ventana de charla que lee el director en cada llamada (LG-27: 30–60 s). */
export const VENTANA_S = 45;
/** Se lee cada 5–8 s: a los 5 s si cerró una frase, a los 8 s sí o sí. */
export const CADA_MIN_S = 5;
export const CADA_MAX_S = 8;
/** La primera slide no espera el ritmo normal: el comienzo de la charla es lo que más se nota. */
export const PRIMERA_MIN_S = 2.5;
export const PRIMERA_MAX_S = 4;

/** ¿Toca pedirle una lectura al motor ahora? */
export function tocaLeer(ultimo: Segmento, ultimaLecturaMs: number, finalizando: boolean): boolean {
  if (finalizando) return true;
  const desde = (ultimo.endMs - ultimaLecturaMs) / 1000;
  const primera = ultimaLecturaMs === 0;
  const [min, max] = primera ? [PRIMERA_MIN_S, PRIMERA_MAX_S] : [CADA_MIN_S, CADA_MAX_S];
  return desde >= max || (desde >= min && cierraFrase(ultimo.text));
}

export type Ventana = {
  /** Hasta qué momento de la charla llega. */
  tMs: number;
  /** Los últimos ~45 s de charla. */
  ventana: string;
  /** Solo lo que el motor todavía no leyó. */
  nuevo: string;
  /** Cuántos segundos de charla cubre la ventana. */
  segundos: number;
};

/** Arma lo que se le manda al motor: la ventana reciente y lo que es nuevo desde la última lectura. */
export function armarVentana(segmentos: readonly Segmento[], leidos: number): Ventana | null {
  const ultimo = segmentos[segmentos.length - 1];
  if (!ultimo) return null;
  const tMs = ultimo.endMs;
  const recientes = segmentos.filter((s) => s.endMs >= tMs - VENTANA_S * 1000);
  const unir = (ss: readonly Segmento[]) => ss.map((s) => s.text.trim()).join(" ");
  return {
    tMs,
    ventana: unir(recientes),
    nuevo: unir(segmentos.slice(leidos)),
    segundos: (tMs - (recientes[0]?.startMs ?? tMs)) / 1000,
  };
}
