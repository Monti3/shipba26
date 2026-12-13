"use client";

import { z } from "zod";

/** STUN público de respaldo: alcanza cuando los dos equipos están en la misma red o con NAT amable. */
export const STUN_PUBLICO = "stun:stun.l.google.com:19302";

const Respuesta = z.object({
  iceServers: z.array(z.object({ urls: z.union([z.string(), z.array(z.string())]), username: z.string().optional(), credential: z.string().optional() })).min(1),
});

/**
 * Servidores ICE. El TURN (si está configurado) lo entrega el servidor con sus credenciales:
 * nunca van en el código del navegador. Si la ruta falla, queda el STUN público.
 */
export async function servidoresIce(): Promise<RTCIceServer[]> {
  try {
    // La página del celular no manda referer (el token va en la URL): acá se manda solo el origen,
    // que es lo que la guardia de /api necesita para saber que el pedido es nuestro.
    const r = await fetch("/api/camara/ice", { cache: "no-store", referrerPolicy: "origin" });
    if (r.ok) return Respuesta.parse(await r.json()).iceServers;
  } catch {}
  return [{ urls: STUN_PUBLICO }];
}
