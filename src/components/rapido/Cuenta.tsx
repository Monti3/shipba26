"use client";

import { useLayoutEffect, useRef } from "react";
import { formatear } from "@/lib/rapido/extraer";

/**
 * Número que cuenta hasta `valor` (o desde el valor anterior si se corrige).
 * Escribe el texto directo en el DOM: cero renders por cuadro.
 */
export function Cuenta({
  valor,
  decimales = 0,
  ms = 650,
  desde: inicio = 0,
}: {
  valor: number;
  decimales?: number;
  ms?: number;
  /** Desde dónde cuenta la primera vez (Variación: del valor viejo al nuevo). */
  desde?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const actual = useRef(inicio);
  useLayoutEffect(() => {
    const desde = actual.current;
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const f = Math.min(1, Math.max(0, (t - t0) / ms));
      const e = 1 - Math.pow(1 - f, 4);
      const v = desde + (valor - desde) * e;
      actual.current = v;
      if (ref.current) ref.current.textContent = formatear(v, decimales);
      if (f < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor, decimales, ms]);
  return (
    <span ref={ref} className="tabular-nums">
      {formatear(inicio, decimales)}
    </span>
  );
}
