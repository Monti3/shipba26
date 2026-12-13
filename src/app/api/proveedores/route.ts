import { connection } from "next/server";
import { hayClaveClaude, MODELO_CLAUDE_ARTISTA, MODELO_CLAUDE_DECISOR } from "@/lib/claude";
import { MODELO_ARTISTA, MODELO_DECISOR } from "@/lib/openai";

/** Qué proveedores de IA tienen clave en este deploy (sin exponer las claves). */
export async function GET() {
  await connection();
  return Response.json({
    gpt: { disponible: Boolean(process.env.OPENAI_API_KEY), director: MODELO_DECISOR, artista: MODELO_ARTISTA },
    claude: { disponible: hayClaveClaude(), director: MODELO_CLAUDE_DECISOR, artista: MODELO_CLAUDE_ARTISTA },
  });
}
