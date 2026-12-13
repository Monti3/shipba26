import { connection } from "next/server";
import { hayClaude, MODELO_ARTISTA_CLAUDE, MODELO_DIRECTOR_CLAUDE } from "@/lib/claude";
import { MODELO_ARTISTA, MODELO_DECISOR } from "@/lib/openai";
import { configElevenLabs } from "@/server/elevenlabs";

/** Qué proveedores de IA tienen clave en este deploy (sin exponer las claves). */
export async function GET() {
  await connection();
  const elevenlabs = configElevenLabs();
  const openai = Boolean(process.env.OPENAI_API_KEY);
  return Response.json({
    gpt: { disponible: Boolean(process.env.OPENAI_API_KEY), director: MODELO_DECISOR, artista: MODELO_ARTISTA },
    // Voz: ElevenLabs en vivo (tiempoReal, WebSocket con token) va primero; el servidor por
    // tramos (/api/transcribir/vivo, ElevenLabs u OpenAI) es el respaldo. Solo booleanos.
    voz: {
      elevenlabs: Boolean(elevenlabs.clave),
      openai,
      tiempoReal: elevenlabs.tiempoReal,
      servidor: Boolean(elevenlabs.clave) || openai,
    },
    claude: { disponible: hayClaude(), director: MODELO_DIRECTOR_CLAUDE, artista: MODELO_ARTISTA_CLAUDE },
  });
}
