"use client";

import { useSyncExternalStore } from "react";

const CONSULTA = "(max-width: 767px)";

function suscribir(avisar: () => void) {
  const mq = window.matchMedia(CONSULTA);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}

/**
 * Pantalla angosta (celular en vertical): el estudio cambia de composición, no solo de tamaño.
 * En el servidor se asume escritorio; el navegador corrige al hidratar.
 */
export function useCompacto() {
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}

/** Alto de la franja de subtítulos y de la fila de arriba en escritorio. */
export const ALTO_FRANJA = 72;
/** El tablero arranca debajo de la cámara (20 + 130 + aire): así la cámara flota sin tapar la slide. */
export const ALTO_FILA = 162;
/** Celular: la slide va arriba, a todo el ancho, debajo de la cabecera. */
const ARRIBA_COMPACTO = "calc(env(safe-area-inset-top, 0px) + 68px)";
const ALTO_COMPACTO = "calc((100vw - 24px) * 0.5625 + 16px)";
/** Dónde termina la slide en celular (ahí empiezan estado y subtítulos). */
export const FIN_ESCENARIO_COMPACTO = `calc(${ARRIBA_COMPACTO} + ${ALTO_COMPACTO})`;

/** Zona de la pantalla donde se proyecta la slide en vivo. */
export function zonaEscenario(compacto: boolean): React.CSSProperties {
  return compacto ? { top: ARRIBA_COMPACTO, height: ALTO_COMPACTO } : { top: ALTO_FILA, bottom: ALTO_FRANJA };
}
