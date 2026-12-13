import type { Lectura } from "./lectura";
import { estaCompleta, POLITICA_LEGADA, type PoliticaLienzo } from "./politica";

/**
 * Tres decisiones separadas que antes se mezclaban en «accion: nueva»:
 * - cambiar de plano (lo decide la intención visual, no esto),
 * - paginar una slide llena: la explicación SIGUE; solo falta lugar («pagina»),
 * - cerrar una idea editorial («idea»), o cambiar de tema de verdad («tema»).
 *
 * Solo «idea» y «tema» cierran la idea anterior (en el vivo: cortan el reel). «tema» además libera el
 * mundo visual previo. «pagina» conserva objeto, fase y cámara. Nunca se corta por tiempo de slide.
 */
export const CAMBIOS = ["pagina", "idea", "tema"] as const;
export type Cambio = (typeof CAMBIOS)[number];
export type Transicion = "continua" | Cambio;

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function clasificarTransicion(entrada: {
  efecto: "nada" | "nueva" | "ampliada";
  /** La slide que estaba en pantalla antes de esta lectura (null al empezar). */
  previa: { tema: string; creadaEnMs: number; ampliaciones: number } | null;
  lectura: Pick<Lectura, "tema"> & { cambio?: Cambio | null };
  tMs: number;
  politica?: PoliticaLienzo;
}): Transicion {
  const { efecto, previa, lectura, tMs, politica = POLITICA_LEGADA } = entrada;
  if (efecto !== "nueva") return "continua";
  if (!previa) return "idea";
  const mismoTema = normal(previa.tema) === normal(lectura.tema || previa.tema);
  // Lo que declara el director manda, salvo que diga «pagina» con otro tema: eso es un cambio de tema.
  if (lectura.cambio === "tema" || !mismoTema) return "tema";
  if (lectura.cambio === "pagina" || lectura.cambio === "idea") return lectura.cambio;
  return estaCompleta(previa, tMs, politica) ? "pagina" : "idea";
}

/** Cierra la idea anterior (en el vivo, corta su reel). Una paginación jamás. */
export const cierraIdea = (t: Transicion) => t === "idea" || t === "tema";
/** Libera el mundo visual previo: solo un cambio de tema real. */
export const liberaMundo = (t: Transicion) => t === "tema";
