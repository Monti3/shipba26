import { generarRica } from "@/lib/artista";
import { resumenParaIA } from "@/lib/lienzo";
import { leerSimulado } from "@/lib/simulado";
import type { MotorDeSlides } from "../puertos";

/**
 * Motor con IA detrás de las rutas /api/decidir (director) y /api/artista (slide rica).
 * Qué modelo hay del otro lado (GPT, Claude Opus) es asunto de las rutas: acá no cambia nada.
 */
export function crearMotorHttp(base = ""): MotorDeSlides {
  return {
    async leer(p, signal) {
      const res = await fetch(`${base}/api/decidir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          brief: p.brief,
          lienzo: resumenParaIA(p.lienzo, p.tMs),
          ventana: p.ventana,
          nuevo: p.nuevo,
          segundos: p.segundos,
        }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(datos.error ?? `HTTP ${res.status}`);
      return datos.lectura;
    },
    generarRica: (p, alParcial, signal) => generarRica(p.slide, p.brief, "claude", p.reintento, alParcial, signal),
  };
}

/** Motor sin IA ni red, para probar la interfaz y el kit. No es lo que se muestra en la demo. */
export function crearMotorSimulado(): MotorDeSlides {
  return {
    leer: async (p) => leerSimulado(p.lienzo, p.ventana),
    generarRica: (p, alParcial, signal) => generarRica(p.slide, p.brief, "simulado", p.reintento, alParcial, signal),
  };
}
