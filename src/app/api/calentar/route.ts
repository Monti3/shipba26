import { calentar, proveedorActivo } from "@/lib/ia";

/** La misma decisión de modo que el cliente: ?motor=v2 (ensayo), ?escena=1 (Codex) o nada (V1). */
function juegoDelCalentamiento(q: URLSearchParams): "clasico" | "visual" | "v2" {
  return q.get("motor") === "v2" ? "v2" : q.get("escena") === "1" ? "visual" : "clasico";
}

/**
 * Precalienta la IA antes de la charla (y cada ~4 min mientras dura): deja en caché
 * el prompt del artista y compilado el esquema del director. Sin clave de Claude no hace nada.
 * Responde qué proveedor y modelos están activos, y los tokens escritos/leídos de caché.
 */
export async function POST(req: Request) {
  try {
    return Response.json({
      ...proveedorActivo(),
      calentado: await calentar(juegoDelCalentamiento(new URL(req.url).searchParams)),
    });
  } catch (e) {
    return Response.json({ ...proveedorActivo(), error: (e as Error).message }, { status: 502 });
  }
}

export const maxDuration = 30;
