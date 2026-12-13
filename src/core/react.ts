"use client";

import { useMemo, useSyncExternalStore } from "react";
import { crearLector, type Store } from "./store";

/**
 * Lee una parte del store desde React. El componente se vuelve a dibujar solo cuando
 * cambia lo que eligió el selector.
 *
 *   const titulo = useStore(sesion.store, (e) => slideActual(e.lienzo)?.titulo ?? "");
 *
 * Si el selector arma un objeto o un arreglo nuevo, pasá `superficial` como tercer argumento.
 * Definí el selector fuera del componente (o con useCallback) para no perder la memoria en cada render.
 */
export function useStore<E, S>(
  store: Pick<Store<E, never, never>, "obtener" | "suscribir">,
  selector: (estado: E) => S,
  igual?: (a: S, b: S) => boolean,
): S {
  const leer = useMemo(() => crearLector(store.obtener, selector, igual), [store, selector, igual]);
  return useSyncExternalStore(store.suscribir, leer, leer);
}
