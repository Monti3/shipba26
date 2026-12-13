"use client";

import { supabase } from "@/lib/publico";
import type { AbrirSenal } from "./enlace";

/**
 * Señalización por Supabase Realtime (broadcast, sin tablas): el mismo proyecto que usa el
 * público, en un canal `cam:<hash del token>`. El canal es un punto de encuentro, no un
 * secreto: lo que protege la conversación es el sellado de `enlace.ts`.
 */
export const senalDisponible = () => Boolean(supabase());

export const senalSupabase: AbrirSenal = (canal, al) => {
  const sb = supabase();
  if (!sb) {
    queueMicrotask(() => al.estado("caida"));
    return { enviar: () => {}, cerrar: () => {} };
  }
  let conectada = false;
  const c = sb.channel(canal, { config: { broadcast: { self: false, ack: false } } });
  c.on("broadcast", { event: "m" }, ({ payload }) => al.mensaje(payload));
  c.subscribe((s) => {
    const ahora = s === "SUBSCRIBED";
    if (ahora === conectada && s !== "CHANNEL_ERROR") return;
    conectada = ahora;
    al.estado(ahora ? "conectada" : "caida");
  });
  return {
    enviar: (payload) => {
      if (conectada) void c.send({ type: "broadcast", event: "m", payload });
    },
    cerrar: () => void sb.removeChannel(c),
  };
};
