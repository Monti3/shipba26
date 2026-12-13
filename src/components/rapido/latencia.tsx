"use client";

/**
 * Medición real «palabra → dibujo» del carril rápido.
 *
 * - llegada(firma): momento en que el texto con ese dato llegó al carril
 *   (la prop `marca` de <CarrilRapido>, o performance.now() al recibirlo).
 * - reportar(firma, ms): lo llama cada pieza en el primer cuadro en que el
 *   dato está pintado (rAF tras el commit, o el cuadro WebGL del globo).
 *
 * Una «firma» identifica un dato y su valor: si el parcial lo corrige
 * («Corea» → «Corea del Norte»), es una firma nueva y se vuelve a medir.
 */

import { createContext, useContext, useLayoutEffect } from "react";
import type { Item } from "@/lib/rapido/extraer";

export type Latencia = {
  llegada: (firma: string) => number;
  reportar: (firma: string, ms: number) => void;
  ms: (firma: string) => number | undefined;
  /** Rótulos técnicos («N ms desde la palabra», pila de tipos). En el escenario van apagados. */
  rotulos?: boolean;
};

export const LatenciaCtx = createContext<Latencia>({
  llegada: () => performance.now(),
  reportar: () => {},
  ms: () => undefined,
  rotulos: true,
});

export const useLatencia = () => useContext(LatenciaCtx);

export function firmaDe(it: Item): string {
  if (it.tipo === "lugar") return `${it.id}:${it.lugar.nombre}`;
  if (it.tipo === "anio") return `${it.id}:${it.anio}`;
  return `${it.id}:${it.valor}:${it.escala ?? ""}:${it.unidad}`;
}

/** Reporta el primer cuadro pintado con esta firma y devuelve los ms medidos. */
export function useDibujado(firma: string): number | undefined {
  const ctx = useLatencia();
  useLayoutEffect(() => {
    if (ctx.ms(firma) !== undefined) return;
    const t0 = ctx.llegada(firma);
    const raf = requestAnimationFrame(() => ctx.reportar(firma, performance.now() - t0));
    return () => cancelAnimationFrame(raf);
  }, [ctx, firma]);
  return ctx.ms(firma);
}

export function textoLatencia(ms: number | undefined): string {
  return ms === undefined ? "midiendo…" : `${Math.round(ms)} ms desde la palabra`;
}
