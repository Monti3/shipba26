import { z } from "zod";
import { BriefSchema } from "@/lib/brief";
import { escribirArtista } from "@/lib/ia";
import { ErrorConfig } from "@/lib/openai";
import { limitarSalida } from "@/server/salida";

const EntradaSchema = z.object({
  brief: BriefSchema,
  titulo: z.string().min(1).max(300),
  idea: z.string().max(1000),
  visualIdea: z.string().min(1).max(3000),
  transcripcion: z.string().max(20000),
  errorAnterior: z.string().max(4000).nullable(),
  codigoAnterior: z.string().max(60000).nullable(),
  /** Ideas para sumar como pieza a la escena que ya está en pantalla (`codigoAnterior`). */
  sumar: z.array(z.string().min(1).max(400)).max(4).optional(),
  proveedor: z.enum(["gpt", "claude", "simulado"]).default("claude"),
});

/**
 * Artista: escribe el código vivo de la slide rica y lo manda en streaming (texto plano).
 * Claude Opus 5.5 si hay clave; si no, OpenAI. Con Claude, la última línea del stream es
 * un comentario `<!--lg:m {...}-->` con las métricas del servidor (primer token, caché, tokens).
 */
export async function POST(req: Request) {
  const entrada = EntradaSchema.safeParse(await req.json());
  if (!entrada.success) {
    return Response.json({ error: entrada.error.message }, { status: 400 });
  }
  try {
    const { stream, proveedor, modelo, rapido } = await escribirArtista(entrada.data, req.signal, entrada.data.proveedor === "gpt" ? "gpt" : "claude");
    return new Response(limitarSalida(stream), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        // Sin esto, algunos proxies juntan los trozos y el código llega de golpe.
        "X-Accel-Buffering": "no",
        "X-Modelo": modelo,
        "X-Proveedor": proveedor,
        "X-Rapido": rapido ? "1" : "0",
      },
    });
  } catch (e) {
    const estado = e instanceof ErrorConfig ? 501 : 502;
    return Response.json({ error: (e as Error).message }, { status: estado });
  }
}

/** Vercel: la slide rica se escribe en streaming y puede tardar. */
export const maxDuration = 120;
