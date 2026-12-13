import { FotoVisual } from "@/core/dominio/visual";
import { z } from "zod";
import { BriefSchema } from "@/lib/brief";
import { leerDirector } from "@/lib/ia";
import { LecturaSchema } from "@/lib/lienzo";
import { ErrorConfig } from "@/lib/openai";

const EntradaSchema = z.object({
  escena: FotoVisual.optional(),
  // Solo el ensayo (/vivo?motor=v2) lo manda; V1 y escena=1 llegan sin este campo, como siempre.
  motor: z.literal("v2").optional(),
  brief: BriefSchema,
  lienzo: z.unknown(),
  ventana: z.string().min(1).max(12000),
  nuevo: z.string().max(6000),
  segundos: z.number(),
  proveedor: z.enum(["gpt", "claude", "simulado"]).default("claude"),
});

/**
 * Director: lee la ventana de la charla y devuelve una lectura (LG-27).
 * Claude (modelo rápido, JSON con esquema) si hay clave; si no, OpenAI.
 * Devuelve también `ms` (tiempo del modelo en el servidor), `modelo`, `proveedor` y `cache`.
 */
export async function POST(req: Request) {
  const entrada = EntradaSchema.safeParse(await req.json());
  if (!entrada.success) {
    return Response.json({ error: entrada.error.message }, { status: 400 });
  }
  const t0 = Date.now();
  try {
    const { crudo, proveedor, modelo, uso } = await leerDirector(
      entrada.data,
      entrada.data.proveedor === "gpt" ? "gpt" : "claude",
    );
    const lectura = LecturaSchema.safeParse(crudo);
    if (!lectura.success) {
      return Response.json({ error: `La IA devolvió un JSON inválido: ${lectura.error.message}` }, { status: 502 });
    }
    return Response.json({
      lectura: lectura.data,
      modelo,
      proveedor,
      ms: Date.now() - t0,
      cache: uso ? { leidos: uso.cacheLeidos, escritos: uso.cacheEscritos } : null,
    });
  } catch (e) {
    const estado = e instanceof ErrorConfig ? 501 : 502;
    return Response.json({ error: (e as Error).message }, { status: estado });
  }
}

/** Vercel: una lectura tarda ~1 s; el margen cubre un reintento y el respaldo. */
export const maxDuration = 30;
