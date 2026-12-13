/**
 * Política del tablero: las reglas que cambian entre el estudio (V1), las pruebas de la escena
 * (/vivo?escena=1, LEGADA) y el ensayo V2 (/vivo?motor=v2). Todo lo que reciba una política la
 * toma como último argumento y por defecto usa la LEGADA; `politicaDe` dice cuál va en cada modo.
 *
 * V2 trae los aportes de Mateo (3a0c391): puntos sin repetir, «ampliar» solo si suma algo,
 * tipo estable, slide completa a los 25 s (o 14 s con dos ampliaciones), indicaciones al
 * director, bocetos que alternan y textos un poco más largos en la slide base.
 */
export type PoliticaLienzo = {
  nombre: "legado" | "v2" | "estudio";
  /** Puntos visibles por slide. */
  maxPuntos: number;
  /** Una slide nueva no repite lo que ya mostraron las anteriores; «ampliar» solo suma lo nuevo. */
  filtrarRepetidos: boolean;
  /** «ampliar» sin texto ni dato nuevo no toca la pantalla, y nunca reescribe título ni idea. */
  ampliarSoloConNovedad: boolean;
  /** El tipo (y con él el dibujo) no salta, salvo que la idea pase a pedir un visual. */
  tipoEstable: boolean;
  /** Segundos en pantalla a partir de los cuales la slide está «completa» (null: nunca). */
  completaS: number | null;
  /** Lo mismo, si ya creció `ampliacionesMax` veces. */
  completaCrecidaS: number | null;
  ampliacionesMax: number;
  /** El resumen al director lleva indicaciones, `ya_mostrado` y `completa`. */
  indicaciones: boolean;
  /** Cada slide dura un mínimo: lo que llega antes se suma a ella, y un 3D vivo sigue creciendo (lib/ritmo.ts). */
  ritmo: boolean;
  /** Slide base: boceto que alterna, textos más largos. */
  baseV2: boolean;
};

export const POLITICA_LEGADA: PoliticaLienzo = Object.freeze({
  nombre: "legado",
  maxPuntos: 5,
  filtrarRepetidos: false,
  ampliarSoloConNovedad: false,
  tipoEstable: false,
  completaS: null,
  completaCrecidaS: null,
  ampliacionesMax: Infinity,
  indicaciones: false,
  ritmo: false,
  baseV2: false,
});

export const POLITICA_V2: PoliticaLienzo = Object.freeze({
  nombre: "v2",
  maxPuntos: 4,
  filtrarRepetidos: true,
  ampliarSoloConNovedad: true,
  tipoEstable: true,
  completaS: 25,
  completaCrecidaS: 14,
  ampliacionesMax: 2,
  indicaciones: true,
  ritmo: false,
  baseV2: true,
});

/** El estudio (V1): lo de V2 más el ritmo. Con `ritmo`, cuándo está completa lo decide lib/ritmo.ts. */
export const POLITICA_ESTUDIO: PoliticaLienzo = Object.freeze({
  ...POLITICA_V2,
  nombre: "estudio",
  completaS: 30,
  completaCrecidaS: null,
  ampliacionesMax: Infinity,
  ritmo: true,
});

/** Una slide está completa a los 25 s, o a los 14 s si ya creció dos veces (solo V2). */
export function estaCompleta(
  s: { creadaEnMs: number; ampliaciones: number },
  tMs: number,
  p: PoliticaLienzo = POLITICA_LEGADA,
): boolean {
  if (p.completaS === null) return false;
  const segundos = (tMs - s.creadaEnMs) / 1000;
  return (
    segundos >= p.completaS ||
    (p.completaCrecidaS !== null && s.ampliaciones >= p.ampliacionesMax && segundos >= p.completaCrecidaS)
  );
}
