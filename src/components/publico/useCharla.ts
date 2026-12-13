"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { abrirEnlace, type TransporteEspectador } from "@/core/adaptadores/enlace-supabase";
import type { ReelPublico } from "@/core/dominio/protocolo";
import { recepcionInicial, reducirRecepcion, type EfectoRecepcion, type EstadoRecepcion, type EventoRecepcion } from "@/core/publico/recepcion";
import { crearStore, type Store } from "@/core/store";

export type StoreCharla = Store<EstadoRecepcion, EventoRecepcion, EfectoRecepcion>;

function nuevoStore(codigo: string): StoreCharla {
  const id = Math.random().toString(36).slice(2, 10);
  return crearStore(reducirRecepcion, recepcionInicial(`${codigo}-${id}`, typeof navigator === "undefined" ? true : navigator.onLine));
}

/**
 * Enlace del celular con la charla `charla:<codigo>`. Toda la lógica (secuencia, foto, pedidos de lo
 * que falta, reconexión, latencia) es el reductor puro de `src/core/publico/recepcion.ts`; acá solo
 * se lo conecta con el mundo: el canal, un pulso por segundo y los avisos del navegador
 * (red, pestaña visible). Leé el estado con `useStore(store, selector)`: cada parte de la pantalla
 * se redibuja solo con lo suyo (los subtítulos y el código llegan varias veces por segundo).
 */
export function useCharla(codigo: string, alReelNuevo?: (r: ReelPublico) => void) {
  // Un store por charla: otra charla arranca con el estado limpio.
  const store = useMemo(() => nuevoStore(codigo), [codigo]);
  const avisar = useRef(alReelNuevo);
  useEffect(() => {
    avisar.current = alReelNuevo;
  });

  useEffect(() => {
    if (!codigo) return;
    let transporte: TransporteEspectador | null = null;
    const dejarEfectos = store.alEfecto((e) => {
      switch (e.tipo) {
        case "abrir":
          transporte?.cerrar();
          transporte = abrirEnlace(codigo, {
            alMensaje: (mensaje) => store.despachar({ tipo: "mensaje", mensaje }),
            alEstado: (estado) => store.despachar({ tipo: "transporte", estado }),
            alIncompatible: () => store.despachar({ tipo: "incompatible" }),
          });
          return;
        case "cerrar":
          transporte?.cerrar();
          transporte = null;
          return;
        case "enviar":
          return transporte?.enviar(e.mensaje);
        case "reel-nuevo":
          return avisar.current?.(e.reel);
      }
    });
    const pulso = setInterval(() => store.despachar({ tipo: "tic" }), 1000);
    const red = () => store.despachar({ tipo: "red", enLinea: navigator.onLine });
    const visible = () => store.despachar({ tipo: "visibilidad", visible: document.visibilityState === "visible" });
    // `pageshow` cubre volver con el gesto de atrás (la página sale de la caché congelada).
    const mostrar = (e: PageTransitionEvent) => e.persisted && store.despachar({ tipo: "visibilidad", visible: true });
    window.addEventListener("online", red);
    window.addEventListener("offline", red);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", mostrar);
    // Diagnóstico a mano y pruebas: `__lgEnlace()` devuelve el estado del enlace.
    (window as unknown as { __lgEnlace?: () => EstadoRecepcion }).__lgEnlace = store.obtener;
    store.despachar({ tipo: "reintentar" });
    return () => {
      dejarEfectos();
      clearInterval(pulso);
      window.removeEventListener("online", red);
      window.removeEventListener("offline", red);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", mostrar);
      transporte?.cerrar();
    };
  }, [codigo, store]);

  return store;
}

/** Reloj de la charla (mm:ss desde que arrancó). */
export function useCronometro(inicio: number | null): string | null {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!inicio) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [inicio]);
  if (!inicio) return null;
  const s = Math.max(0, Math.floor((ahora - inicio) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Compartir con la hoja nativa; si no hay, copiar el link. Devuelve qué pasó. */
export async function compartir(datos: { titulo: string; texto?: string; url: string }): Promise<"compartido" | "copiado" | "nada"> {
  try {
    if (navigator.share) {
      await navigator.share({ title: datos.titulo, text: datos.texto, url: datos.url });
      return "compartido";
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return "nada";
  }
  try {
    await navigator.clipboard.writeText(datos.url);
    return "copiado";
  } catch {
    return "nada";
  }
}
