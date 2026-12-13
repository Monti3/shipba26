import type { Slide } from "./lienzo";

/**
 * El 3D crece mientras el speaker habla: cada punto que se suma a una slide interactiva ya
 * visible se dibuja como una pieza nueva dentro de la misma escena, sin recargarla.
 */
export type Pieza = {
  id: string;
  codigo: string;
  /** Cuántos puntos de la slide quedan dibujados con esta pieza. */
  hasta: number;
  estado: "probando" | "lista" | "fallo";
};

type ConRica = {
  puntos: string[];
  rica: { estado: string; html: string | null; puntosAlPedir?: number; piezas?: Pieza[] };
};

/** La interactiva está en pantalla y tiene una escena 3D a la que sumarle cosas. */
export const puedeCrecer = (s: ConRica) => s.rica.estado === "lista" && !!s.rica.html?.includes("escena3d(");

/** Puntos que la charla sumó y todavía no tienen su pieza. Vacío si hay una en camino. */
export function puntosSinDibujar(s: ConRica): string[] {
  const { puntosAlPedir = s.puntos.length, piezas = [] } = s.rica;
  if (!puedeCrecer(s) || piezas.some((p) => p.estado === "probando")) return [];
  return s.puntos.slice(Math.max(puntosAlPedir, ...piezas.map((p) => p.hasta)));
}

/** Lo que hay que mandarle al iframe de la interactiva para que quede al día. */
export const cambiosDeRica = (s: Pick<Slide, "puntos"> & ConRica) => ({
  lgSuma: s.puntos.slice(s.rica.puntosAlPedir ?? s.puntos.length),
  lgPiezas: (s.rica.piezas ?? []).filter((p) => p.estado !== "fallo").map(({ id, codigo }) => ({ id, codigo })),
});

/** Deja solo el cuerpo: los modelos a veces agregan ```, <script> o imports que el kit ya da. */
export function limpiarPieza(texto: string): string {
  const bloque = texto.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/)?.[1] ?? texto;
  const codigo = bloque
    .replace(/^\s*```[a-zA-Z]*\s*$/gm, "")
    .replace(/<\/?script[^>]*>/gi, "")
    .replace(/^\s*import\s.*$/gm, "")
    .trim();
  if (!errorDeSintaxis(codigo)) return codigo;
  // Notas del modelo antes del código: se saltean las líneas de arriba hasta que lo que queda se entienda.
  const lineas = codigo.split("\n");
  for (let i = 1; i < lineas.length; i++) {
    const resto = lineas.slice(i).join("\n").trim();
    if (resto.includes("esc.") && !errorDeSintaxis(resto)) return resto;
  }
  return codigo;
}

/**
 * Si el código está mal escrito, devuelve el error. Solo lo analiza, nunca lo ejecuta: un error
 * de sintaxis dentro del iframe no dice de qué pieza vino y haría rehacer la slide entera.
 */
export function errorDeSintaxis(codigo: string): string | null {
  try {
    const FuncionAsync = (async () => {}).constructor as FunctionConstructor;
    new FuncionAsync("LG", "esc", "THREE", "caja", codigo);
    return null;
  } catch (e) {
    return e instanceof SyntaxError ? e.message : null;
  }
}
