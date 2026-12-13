import { z } from "zod";

/**
 * Reel: un tramo de la cámara cortado cuando se cierra una idea.
 * El video (Blob) NO vive en el dominio: lo guarda el adaptador de grabación; acá solo
 * van los datos y dónde se puede ver.
 */
export const ESTADOS_REEL = ["local", "subiendo", "publicado", "sin-subir"] as const;

export const ReelSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  /** Tipo MIME del video. */
  tipo: z.string(),
  duracionMs: z.number().nonnegative(),
  /** Lo que se dijo durante el tramo (subtítulos del reel). */
  texto: z.string(),
  /** URL local (blob:) para verlo en el estudio. */
  urlLocal: z.string().nullable(),
  /** URL pública, cuando ya se subió. */
  urlPublica: z.string().nullable(),
  estado: z.enum(ESTADOS_REEL),
});
export type Reel = z.infer<typeof ReelSchema>;

/** Lo que entrega el grabador al cortar. */
export const ReelCortadoSchema = ReelSchema.pick({ id: true, titulo: true, tipo: true, duracionMs: true, texto: true }).extend({
  urlLocal: z.string().nullable(),
});
export type ReelCortado = z.infer<typeof ReelCortadoSchema>;

/** Un tramo más corto que esto no se corta: se sigue grabando. */
export const REEL_MINIMO_MS = 6000;
