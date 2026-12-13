import { z } from "zod";
import { configElevenLabs } from "@/server/elevenlabs";

/**
 * Token de un solo uso para ElevenLabs en vivo (Scribe v2 Realtime). El navegador abre el
 * WebSocket con este token; la clave queda en el servidor. La guardia (src/server/guardia.ts)
 * exige rol estudio y le pone un límite propio, más bajo que el de los tramos.
 *
 * Doc: POST /v1/single-use-token/realtime_scribe → { token } (un uso, vence a los 15 min).
 */
const RespuestaSchema = z.object({ token: z.string().min(8) });

export async function POST() {
  const c = configElevenLabs();
  const sinCache = { "Cache-Control": "no-store" };
  if (!c.clave || !c.tiempoReal) {
    return Response.json(
      { error: "ElevenLabs en vivo no está configurado (falta ELEVENLABS_API_KEY).", codigo: "sin_clave" },
      { status: 503, headers: sinCache },
    );
  }
  let res: Response;
  try {
    res = await fetch(`${c.api}/v1/single-use-token/realtime_scribe`, {
      method: "POST",
      headers: { "xi-api-key": c.clave },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch (e) {
    return Response.json({ error: `Sin conexión con ElevenLabs (${(e as Error).message}).` }, { status: 502, headers: sinCache });
  }
  if (!res.ok) {
    const detalle = (await res.text().catch(() => "")).slice(0, 200);
    console.error(JSON.stringify({ lg: "elevenlabs", evento: "token_rechazado", estado: res.status, detalle }));
    // Clave inválida o sin permiso: no se arregla reintentando; el navegador pasa a otro motor.
    if (res.status === 401 || res.status === 403) {
      return Response.json({ error: "ElevenLabs rechazó la clave del servidor.", codigo: "clave" }, { status: 503, headers: sinCache });
    }
    const estado = res.status === 429 ? 429 : 502;
    return Response.json({ error: `ElevenLabs respondió ${res.status} al pedir el token.` }, { status: estado, headers: sinCache });
  }
  const datos = RespuestaSchema.safeParse(await res.json().catch(() => null));
  if (!datos.success) {
    return Response.json({ error: "ElevenLabs devolvió un token con forma inesperada." }, { status: 502, headers: sinCache });
  }
  return Response.json({ token: datos.data.token, url: c.tiempoRealUrl, modelo: c.modeloTiempoReal }, { headers: sinCache });
}
