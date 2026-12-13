import { z } from "zod";
import { BriefSchema } from "./brief";
import { ReelSchema } from "./reel";
import { SegmentoSchema } from "./segmento";
import { LienzoSchema } from "./slide";

/** Letras del código de sala: sin las que se confunden (I, L, O). */
export const LETRAS_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const LARGO_CODIGO = 5;
export const CodigoSchema = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(new RegExp(`^[${LETRAS_CODIGO}]{${LARGO_CODIGO}}$`), "Código de sala inválido"));

/** Código corto de sala. `azar` devuelve enteros no negativos (crypto en el navegador). */
export function nuevoCodigo(azar: (cuantos: number) => ArrayLike<number>): string {
  const n = azar(LARGO_CODIGO);
  let codigo = "";
  for (let i = 0; i < LARGO_CODIGO; i++) codigo += LETRAS_CODIGO[n[i] % LETRAS_CODIGO.length];
  return codigo;
}

export const FASES = ["preparacion", "en-vivo", "terminada"] as const;
export const FaseSchema = z.enum(FASES);
export type Fase = z.infer<typeof FaseSchema>;

export const MODOS = ["ia", "simulado"] as const;
export const ModoSchema = z.enum(MODOS);
/** Con qué motor se generan las slides. Sumar un motor = sumar un valor acá y su adaptador. */
export type Modo = z.infer<typeof ModoSchema>;

/** Sesión: una transmisión en vivo, identificada por su código de sala. */
export const SesionSchema = z.object({
  id: z.string(),
  /** Null mientras no salió en vivo (o en el laboratorio con charla grabada). */
  codigo: z.string().nullable(),
  fase: FaseSchema,
  /** Reloj de pared (ms) al salir en vivo y al terminar. */
  inicio: z.number().nullable(),
  fin: z.number().nullable(),
});
export type Sesion = z.infer<typeof SesionSchema>;

export const VERSION_CHARLA = 1;

/**
 * Charla: lo que queda de una sesión para publicar y volver a ver (LG-29).
 * Es un documento autocontenido y versionado: se puede guardar tal cual.
 */
export const CharlaSchema = z.object({
  v: z.literal(VERSION_CHARLA),
  sesion: SesionSchema,
  brief: BriefSchema,
  segmentos: z.array(SegmentoSchema),
  lienzo: LienzoSchema,
  reels: z.array(ReelSchema),
});
export type Charla = z.infer<typeof CharlaSchema>;
