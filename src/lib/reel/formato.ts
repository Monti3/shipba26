"use client";

import { useSyncExternalStore } from "react";
import { esFormatoReel, FORMATO_REEL_POR_DEFECTO, type FormatoReel } from "@/core/dominio/encuadre";

/**
 * Formato de los reels, elegido por el speaker (bandeja de reels o mesa de pruebas). Se
 * guarda en el dispositivo y vale desde el próximo reel que se corte.
 */
const CLAVE = "lg-formato-reel";
const oyentes = new Set<() => void>();
let memoria: FormatoReel | null = null;

export function formatoReel(): FormatoReel {
  if (memoria) return memoria;
  if (typeof window === "undefined") return FORMATO_REEL_POR_DEFECTO;
  let guardado: string | null = null;
  try {
    guardado = localStorage.getItem(CLAVE);
  } catch {}
  memoria = esFormatoReel(guardado) ? guardado : FORMATO_REEL_POR_DEFECTO;
  return memoria;
}

export function fijarFormatoReel(formato: FormatoReel) {
  memoria = formato;
  try {
    localStorage.setItem(CLAVE, formato);
  } catch {}
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};

export function useFormatoReel(): FormatoReel {
  return useSyncExternalStore(suscribir, formatoReel, () => FORMATO_REEL_POR_DEFECTO);
}

export const NOMBRE_FORMATO: Record<FormatoReel, string> = { educativo: "Educativo", camara: "Cámara" };
