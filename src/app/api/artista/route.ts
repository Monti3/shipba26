import { z } from "zod";
import { BriefSchema } from "@/lib/brief";
import { chatStream, ErrorConfig, ESFUERZO_ARTISTA, MODELO_ARTISTA } from "@/lib/openai";
import { mensajeArtista, SISTEMA_ARTISTA } from "@/lib/prompts";
import { limitarSalida } from "@/server/salida";

const EntradaSchema = z.object({
  brief: BriefSchema,
  titulo: z.string().min(1).max(300),
  idea: z.string().max(1000),
  visualIdea: z.string().min(1).max(3000),
  transcripcion: z.string().max(20000),
  errorAnterior: z.string().max(4000).nullable(),
  codigoAnterior: z.string().max(60000).nullable(),
});

/** Artista: escribe el código vivo de la slide rica y lo manda en streaming. */
export async function POST(req: Request) {
  const entrada = EntradaSchema.safeParse(await req.json());
  if (!entrada.success) {
    return Response.json({ error: entrada.error.message }, { status: 400 });
  }
  try {
    const stream = await chatStream(MODELO_ARTISTA, [
      { role: "system", content: SISTEMA_ARTISTA },
      { role: "user", content: mensajeArtista(entrada.data) },
    ], 90000, ESFUERZO_ARTISTA);
    return new Response(limitarSalida(stream), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Modelo": MODELO_ARTISTA,
      },
    });
  } catch (e) {
    const estado = e instanceof ErrorConfig ? 501 : 502;
    return Response.json({ error: (e as Error).message }, { status: estado });
  }
}

/** Vercel: la slide rica se escribe en streaming y puede tardar. */
export const maxDuration = 120;
