"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/publico";

/**
 * Charlas en vivo, de verdad: pregunta en el vestíbulo de Supabase («quien») y cada
 * estudio en vivo contesta con su código y la última frase que dijo (`anunciarCharla`).
 * Repregunta cada pocos segundos, así la frase se actualiza sola y las charlas que
 * terminaron (o se cortaron) desaparecen cuando dejan de contestar.
 */

const VESTIBULO = "charlas";
const CADA_MS = 5000;
const VENCE_MS = 13000;
const PRIMERA_ESPERA_MS = 2500;

export type CharlaEnVivo = { codigo: string; frase: string; visto: number };
export type EstadoVestibulo = "buscando" | "listo" | "error" | "apagado";

export function useCharlasEnVivo() {
  const [charlas, setCharlas] = useState<CharlaEnVivo[]>([]);
  const [estado, setEstado] = useState<EstadoVestibulo>(() => (supabase() ? "buscando" : "apagado"));

  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    const vistas = new Map<string, CharlaEnVivo>();
    const publicar = () => {
      const ahora = Date.now();
      for (const [k, c] of vistas) if (ahora - c.visto > VENCE_MS) vistas.delete(k);
      setCharlas([...vistas.values()].sort((a, b) => a.codigo.localeCompare(b.codigo)));
    };

    const canal = sb.channel(VESTIBULO, { config: { broadcast: { self: false } } });
    canal.on("broadcast", { event: "vivo" }, ({ payload }) => {
      const codigo = String(payload?.codigo ?? "").toUpperCase();
      if (!/^[A-Z]{5}$/.test(codigo)) return;
      vistas.set(codigo, { codigo, frase: String(payload?.titulo ?? "").trim(), visto: Date.now() });
      publicar();
      setEstado("listo");
    });

    const preguntar = () => void canal.send({ type: "broadcast", event: "quien", payload: {} });
    let ciclo: ReturnType<typeof setInterval> | undefined;
    let primera: ReturnType<typeof setTimeout> | undefined;
    canal.subscribe((s) => {
      if (s === "SUBSCRIBED") {
        setEstado((e) => (e === "error" ? "buscando" : e));
        preguntar();
        clearInterval(ciclo);
        ciclo = setInterval(() => {
          preguntar();
          publicar();
        }, CADA_MS);
        primera = setTimeout(() => setEstado((e) => (e === "buscando" ? "listo" : e)), PRIMERA_ESPERA_MS);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setEstado("error");
    });

    return () => {
      clearInterval(ciclo);
      clearTimeout(primera);
      void sb.removeChannel(canal);
    };
  }, []);

  return { charlas, estado };
}
