import { PedidoPortadaSchema } from "@/core/dominio/portada";
import { envServidor } from "@/env/servidor";
import { ErrorPortada, generarFondoPortada } from "@/server/portada";

/**
 * Portada de un reel (`POST /api/portada`).
 * Entra { titulo, tema, tipo, extracto, formato: "9:16" } → sale { imagen (data URL, sin
 * título), modelo, ms, simulada }. El estudio le superpone el título en un canvas y sube la
 * portada compuesta a Storage (`clips/portadas/…`): ver src/lib/portadas.ts.
 *
 * La guardia (src/server/guardia.ts) ya filtró origen, rol estudio, tamaño y tasa.
 * Si falla, el error es claro y el reel sigue con su cuadro como miniatura.
 *
 * Probar: sin clave, `LIVEGUIDE_PORTADA_SIMULADA=1 pnpm dev` y abrir /dev/portadas (imagen de
 * prueba local, sin costo). Con clave: OPENAI_API_KEY en .env.local (sin la variable de
 * simulación), abrir /dev/portadas: tres portadas reales, ~10–60 s cada una.
 */
export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "El cuerpo tiene que ser JSON.", codigo: "entrada" }, { status: 400 });
  }
  const entrada = PedidoPortadaSchema.safeParse(json);
  if (!entrada.success) {
    return Response.json({ error: entrada.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), codigo: "entrada" }, { status: 400 });
  }
  const env = envServidor();
  try {
    const r = await generarFondoPortada(entrada.data, {
      clave: env.OPENAI_API_KEY,
      modelo: env.OPENAI_IMAGE_MODEL,
      calidad: env.OPENAI_IMAGE_QUALITY,
      simulada: env.LIVEGUIDE_PORTADA_SIMULADA ?? false,
      timeoutMs: 100_000,
    });
    return Response.json(r, { headers: { "Cache-Control": "no-store", "X-Modelo": r.modelo } });
  } catch (e) {
    if (e instanceof ErrorPortada) {
      console.warn(JSON.stringify({ lg: "portada", evento: "error", codigo: e.codigo, estado: e.estado }));
      return Response.json({ error: e.message, codigo: e.codigo }, { status: e.estado, headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: (e as Error).message, codigo: "interno" }, { status: 500 });
  }
}

/** Una imagen vertical tarda de 10 a 60 s; las complejas, hasta 2 min (docs de OpenAI). */
export const maxDuration = 120;
