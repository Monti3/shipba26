import { connection } from "next/server";
import { servidoresIce } from "@/server/ice";

/**
 * Servidores ICE para emparejar la cámara del celular. Pasa por la guardia de /api (sesión
 * firmada y límite de tasa): las credenciales de TURN no quedan abiertas al mundo.
 */
export async function GET() {
  await connection();
  return Response.json({ iceServers: servidoresIce(process.env, Date.now()) }, { headers: { "Cache-Control": "no-store" } });
}
