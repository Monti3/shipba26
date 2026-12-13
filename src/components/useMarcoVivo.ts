"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Le pasa cambios a una slide ya cargada, sin recargar su iframe (ver `lib/actualizador.ts`).
 * Lo que llega antes de que el iframe esté listo se manda apenas carga.
 */
export function useMarcoVivo(mensaje: object | null) {
  const marco = useRef<HTMLIFrameElement>(null);
  const cargado = useRef(false);
  const ultimo = useRef(mensaje);
  useEffect(() => {
    ultimo.current = mensaje;
    if (mensaje && cargado.current) marco.current?.contentWindow?.postMessage(mensaje, "*");
  }, [mensaje]);
  const alCargar = useCallback(() => {
    cargado.current = true;
    if (ultimo.current) marco.current?.contentWindow?.postMessage(ultimo.current, "*");
  }, []);
  return { marco, alCargar };
}
