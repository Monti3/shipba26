import { z } from "zod";

/**
 * Qué forma tiene la idea: lo elige el director y decide el dibujo de la slide mientras se arma
 * la interactiva (ver `lib/boceto.ts`). Es la relación entre las partes, no el tema.
 */
export const DIBUJOS = ["orbita", "capas", "red", "camino", "ciclo", "engranajes", "balanza", "crecimiento", "convergencia", "nucleo", "ondas", "momentos", "voz"] as const;
export const DibujoSchema = z.enum(DIBUJOS);
export type Dibujo = z.infer<typeof DibujoSchema>;
