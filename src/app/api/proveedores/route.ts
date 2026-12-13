import { connection } from "next/server";
import { hayClaude, MODELO_ARTISTA_CLAUDE, MODELO_DIRECTOR_CLAUDE } from "@/lib/claude";
import { MODELO_ARTISTA, MODELO_DECISOR } from "@/lib/openai";

/** Qué proveedores de IA tienen clave en este deploy (sin exponer las claves). */
export async function GET() {
  await connection();
  return Response.json({
    gpt: { disponible: Boolean(process.env.OPENAI_API_KEY), director: MODELO_DECISOR, artista: MODELO_ARTISTA },
    claude: { disponible: hayClaude(), director: MODELO_DIRECTOR_CLAUDE, artista: MODELO_ARTISTA_CLAUDE },
  });
}
