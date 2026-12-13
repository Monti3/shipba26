import { z } from "zod";

/**
 * Latencias de la cadena en vivo. Cada etapa se mide por separado para saber dónde
 * se va el tiempo; `voz-a-slide` es la que siente el público.
 */
export const ETAPAS = [
  "director", // pedido de lectura → lectura
  "artista", // pedido de slide rica → código completo
  "prueba", // código completo → el iframe confirma que anda
  "voz-a-slide", // fin de la frase → slide base en pantalla
  "subida-reel", // reel cortado → URL pública
] as const;
export const EtapaSchema = z.enum(ETAPAS);
export type Etapa = z.infer<typeof EtapaSchema>;

export const MedicionSchema = z.object({
  etapa: EtapaSchema,
  ms: z.number().nonnegative(),
  /** Cuándo se midió (reloj de pared, ms). */
  en: z.number(),
  /** A qué se refiere (id de slide o de reel), si aplica. */
  ref: z.string().optional(),
});
export type Medicion = z.infer<typeof MedicionSchema>;

export const MAX_MEDICIONES = 300;

export function registrar(lista: readonly Medicion[], m: Medicion, max = MAX_MEDICIONES): Medicion[] {
  return [...lista.slice(-(max - 1)), { ...m, ms: Math.max(0, Math.round(m.ms)) }];
}

export type Resumen = { n: number; ultimo: number | null; promedio: number | null; p50: number | null; p95: number | null };

function percentil(ordenados: number[], p: number): number {
  const i = Math.min(ordenados.length - 1, Math.max(0, Math.ceil(p * ordenados.length) - 1));
  return ordenados[i];
}

export function resumir(lista: readonly Medicion[], etapa: Etapa): Resumen {
  const ms = lista.filter((m) => m.etapa === etapa).map((m) => m.ms);
  if (ms.length === 0) return { n: 0, ultimo: null, promedio: null, p50: null, p95: null };
  const ordenados = [...ms].sort((a, b) => a - b);
  return {
    n: ms.length,
    ultimo: ms[ms.length - 1],
    promedio: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length),
    p50: percentil(ordenados, 0.5),
    p95: percentil(ordenados, 0.95),
  };
}
