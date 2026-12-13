import { z } from "zod";
import { BriefSchema } from "@/lib/brief";
import { LecturaSchema } from "@/lib/lienzo";
import { claudeJson, MODELO_CLAUDE_DECISOR } from "@/lib/claude";
import { chatJson, ErrorConfig, MODELO_DECISOR } from "@/lib/openai";
import { ESQUEMA_LECTURA, mensajeDirector, SISTEMA_DIRECTOR } from "@/lib/prompts";

const EntradaSchema = z.object({
  brief: BriefSchema,
  lienzo: z.unknown(),
  ventana: z.string().min(1).max(12000),
  nuevo: z.string().max(6000),
  segundos: z.number(),
  proveedor: z.enum(["gpt", "claude"]).default("gpt"),
});

/** Director: lee la ventana de la charla y devuelve una lectura (LG-27). */
export async function POST(req: Request) {
  const entrada = EntradaSchema.safeParse(await req.json());
  if (!entrada.success) {
    return Response.json({ error: entrada.error.message }, { status: 400 });
  }
  const t0 = Date.now();
  try {
    const mensajes = [
      { role: "system" as const, content: SISTEMA_DIRECTOR },
      { role: "user" as const, content: mensajeDirector(entrada.data) },
    ];
    const claude = entrada.data.proveedor === "claude";
    const modelo = claude ? MODELO_CLAUDE_DECISOR : MODELO_DECISOR;
    const crudo = claude
      ? await claudeJson(modelo, mensajes, ESQUEMA_LECTURA)
      : await chatJson(modelo, mensajes, "lectura_director", ESQUEMA_LECTURA);
    const lectura = LecturaSchema.safeParse(crudo);
    if (!lectura.success) {
      return Response.json(
        { error: `La IA devolvió un JSON inválido: ${lectura.error.message}` },
        { status: 502 },
      );
    }
    return Response.json({ lectura: lectura.data, modelo, ms: Date.now() - t0 });
  } catch (e) {
    const estado = e instanceof ErrorConfig ? 501 : 502;
    return Response.json({ error: (e as Error).message }, { status: estado });
  }
}
