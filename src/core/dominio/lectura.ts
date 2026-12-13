import {Intencion} from "@/core/dominio/visual";
import { z } from "zod";
import { DibujoSchema } from "./dibujo";

/** Clases de explicación que distingue el director (LG-27). */
export const TIPOS = ["concepto", "proceso", "mecanismo", "comparacion", "dato", "historia", "opinion"] as const;
export const TipoSchema = z.enum(TIPOS);
export type Tipo = z.infer<typeof TipoSchema>;

export const ACCIONES = ["seguir", "ampliar", "nueva"] as const;
export const AccionSchema = z.enum(ACCIONES);
export type Accion = z.infer<typeof AccionSchema>;

export const DatoSchema = z.object({ valor: z.string(), etiqueta: z.string() });
export type Dato = z.infer<typeof DatoSchema>;

/**
 * Lectura del director: qué idea se está explicando en la ventana de charla y qué
 * hacer con el tablero. Es el ÚNICO formato que un motor (GPT, Claude, carril rápido,
 * simulado) le devuelve al core.
 */
export const LecturaSchema = z.object({
  visual: Intencion.nullable().optional().catch(null),
  /** Solo V2: qué clase de «nueva» es (paginar, otra idea, otro tema). Cualquier otra cosa se ignora. */
  cambio: z.enum(["pagina", "idea", "tema"]).nullable().optional().catch(null),
  tema: z.string(),
  tipo: TipoSchema,
  accion: AccionSchema,
  titulo: z.string(),
  idea: z.string(),
  // Si el motor se pasa de puntos, se recortan en vez de perder toda la lectura.
  puntos: z.array(z.string()).transform((p) => p.slice(0, 4)),
  dato: DatoSchema.nullable(),
  visual_rico: z.boolean(),
  visual_idea: z.string().nullable(),
  confianza: z.number().min(0).max(1),
  /** Forma de la idea para el dibujo inmediato. Sin ella (o con una desconocida) se elige por tipo. */
  dibujo: DibujoSchema.nullable().optional().catch(null),
});
export type Lectura = z.infer<typeof LecturaSchema>;

/** Tipos que pueden pedir una slide rica (3D o 2D interactivo). */
export const TIPOS_RICOS: readonly Tipo[] = ["proceso", "mecanismo", "comparacion", "dato", "concepto"];
export const CONFIANZA_MINIMA = 0.6;
/** Lecturas seguidas que tiene que sostenerse la explicación antes de generar la slide rica. */
export const VENTANAS_SEGUIDAS = 1;

/** La explicación es de un tipo «rico» con confianza suficiente. */
export function sostieneExplicacion(l: Lectura): boolean {
  return TIPOS_RICOS.includes(l.tipo) && l.confianza >= CONFIANZA_MINIMA;
}

export function esElegibleParaRica(l: Lectura): boolean {
  return sostieneExplicacion(l) && l.visual_rico;
}
