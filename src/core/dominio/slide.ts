import { z } from "zod";
import { DibujoSchema } from "./dibujo";
import { DatoSchema, TipoSchema } from "./lectura";

/**
 * Una slide tiene dos capas:
 * - base: título, idea, puntos y dato. Aparece al instante y nunca falla.
 * - rica: código vivo (HTML/JS, 2D o 3D) que corre en un iframe aislado. Tarda y puede fallar;
 *   si falla, queda la base.
 */
export const ESTADOS_RICA = [
  "no", // todavía no corresponde
  "generando", // el motor está escribiendo el código
  "probando", // el código corre oculto hasta confirmar que no rompe
  "lista",
  "fallo", // se agotaron los intentos: queda la slide base
] as const;
export const EstadoRicaSchema = z.enum(ESTADOS_RICA);
export type EstadoRica = z.infer<typeof EstadoRicaSchema>;

/** Transiciones válidas de la capa rica. Cualquier otra es un bug. */
export const TRANSICIONES_RICA: Record<EstadoRica, readonly EstadoRica[]> = {
  no: ["generando"],
  generando: ["probando", "generando", "fallo"],
  probando: ["lista", "generando", "fallo"],
  lista: ["generando", "fallo"],
  fallo: ["generando"],
};
export const puedePasar = (de: EstadoRica, a: EstadoRica) => TRANSICIONES_RICA[de].includes(a);

/** Intentos de generación por slide antes de quedarse con la base. */
export const MAX_INTENTOS_RICA = 2;
/** Si el iframe no avisa nada en este tiempo, la slide se considera rota. */
export const ESPERA_PRUEBA_MS = 15000;

export const RicaSchema = z.object({
  estado: EstadoRicaSchema,
  html: z.string().nullable(),
  visualIdea: z.string().nullable(),
  intentos: z.number().int().nonnegative(),
  /** Sube con cada generación: descarta respuestas y mensajes viejos. */
  version: z.number().int().nonnegative(),
  error: z.string().optional(),
  ms: z.number().optional(),
});
export type Rica = z.infer<typeof RicaSchema>;

export const InvestigacionSlideSchema = z.object({
  nota: z.string(),
  dato: DatoSchema.nullable().optional(),
  fuente: z.string(),
  url: z.string().optional(),
});
export type InvestigacionSlide = z.infer<typeof InvestigacionSlideSchema>;

export const SlideSchema = z.object({
  id: z.string(),
  tema: z.string(),
  tipo: TipoSchema,
  titulo: z.string(),
  idea: z.string(),
  puntos: z.array(z.string()),
  dato: DatoSchema.nullable(),
  /** Dibujo elegido al crearla: no cambia mientras la slide crece. */
  dibujo: DibujoSchema.optional(),
  /** Contexto verificado agregado de forma asíncrona por /api/investigar. */
  investigacion: InvestigacionSlideSchema.optional(),
  /** Sube con cada cambio de la slide base. */
  versionBase: z.number().int().positive(),
  rica: RicaSchema,
  /** Lecturas seguidas en las que la explicación pidió un visual rico. */
  racha: z.number().int().nonnegative(),
  /** Cuántas veces creció (ampliar). */
  ampliaciones: z.number().int().nonnegative(),
  transcripcion: z.string(),
  creadaEnMs: z.number(),
  actualizadaEnMs: z.number(),
});
export type Slide = z.infer<typeof SlideSchema>;

/** El tablero: todas las slides de la charla, agrupadas por tema. */
export const LienzoSchema = z.object({
  slides: z.record(z.string(), SlideSchema),
  orden: z.array(z.string()),
  temas: z.array(z.string()),
  /** Slide actual: la que está explicando el speaker. */
  actual: z.string().nullable(),
});
export type EstadoLienzo = z.infer<typeof LienzoSchema>;

export const lienzoVacio = (): EstadoLienzo => ({ slides: {}, orden: [], temas: [], actual: null });

export const slideActual = (l: EstadoLienzo): Slide | null => (l.actual ? (l.slides[l.actual] ?? null) : null);

/* ----------------------- mensajes del iframe ----------------------- */

export type Capa = "base" | "rica";
/** Token con el que cada iframe se identifica al avisar: `id:capa:versión`. */
export const tokenDe = (id: string, capa: Capa, version: number) => `${id}:${capa}:${version}`;

export const MensajeSlideSchema = z.object({
  lg: z.literal(true),
  token: z.string(),
  tipo: z.enum(["listo", "error"]),
  detalle: z.string().optional(),
});

export type AvisoSlide = { id: string; capa: Capa; version: number; tipo: "listo" | "error"; detalle?: string };

/** Interpreta un postMessage cualquiera. Null si no es un aviso de slide bien formado. */
export function leerAvisoSlide(dato: unknown): AvisoSlide | null {
  const m = MensajeSlideSchema.safeParse(dato);
  if (!m.success) return null;
  const partes = m.data.token.split(":");
  if (partes.length < 3) return null;
  const version = Number(partes[partes.length - 1]);
  const capa = partes[partes.length - 2];
  const id = partes.slice(0, -2).join(":");
  if (!id || !Number.isInteger(version) || (capa !== "base" && capa !== "rica")) return null;
  return { id, capa, version, tipo: m.data.tipo, detalle: m.data.detalle };
}
