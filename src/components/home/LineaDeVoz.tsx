"use client";

import { useEffect, useRef, type RefObject } from "react";
import { cuadro, GUION, nivelVoz, T_INICIO } from "./guion";

/**
 * La línea de voz: un solo trazo blanco que cruza la pantalla de borde a borde. Donde se
 * oye la voz vibra como una onda (que viaja hacia la slide); al llegar a la pantalla se
 * pliega: baja por los dos costados y cierra abajo. Ese trazo es el marco de la slide.
 *
 * Primer acto: los costados bajan mientras se escucha la primera idea y el marco se
 * cierra cuando se la entiende. Después, cada idea nueva recorre el marco con un pulso.
 *
 * Canvas 2D liviano. Solo anima a la vista y con la pestaña visible; con `quieto`
 * (movimiento reducido) pinta un cuadro fijo.
 */

/** Aire por encima de la línea, para que la onda no se corte. */
export const AIRE = 34;
const AMPLITUD = 16;
/** Velocidad a la que la voz viaja por la línea, en px por segundo. */
const VELOCIDAD = 460;
const RADIO = 16;
/** Instante de voz que se pinta en el cuadro fijo. */
const T_QUIETO = GUION[1].t0 + 2.4;

const suave = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

export function LineaDeVoz({
  reloj,
  marco,
  quieto,
  activo,
}: {
  reloj: RefObject<number>;
  marco: RefObject<HTMLDivElement | null>;
  quieto: boolean;
  activo: boolean;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  /** Reloj propio, que sigue al de la demostración sin sus saltos de 100 ms. */
  const tSuave = useRef(T_INICIO);

  useEffect(() => {
    const cv = lienzo.current;
    const m = marco.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !m || !ctx) return;

    let geo = { w: 0, x0: 0, x1: 0, y0: 0, y1: 0 };
    let dpr = 1;
    let cuadroId = 0;

    const medir = () => {
      const a = cv.getBoundingClientRect();
      const b = m.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(a.width * dpr);
      cv.height = Math.round(a.height * dpr);
      geo = { w: a.width, x0: b.left - a.left, x1: b.right - a.left, y0: b.top - a.top, y1: b.bottom - a.top };
    };

    /** Medio marco: desde una esquina de arriba, baja por el costado y va hasta el centro de la base. */
    const mitad = (lado: 1 | -1) => {
      const { x0, x1, y0, y1 } = geo;
      const x = lado === 1 ? x0 : x1;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1 - RADIO);
      ctx.arcTo(x, y1, x + lado * RADIO, y1, RADIO);
      ctx.lineTo((x0 + x1) / 2, y1);
    };

    const pintar = (t: number, fase: number) => {
      const { w, x0, x1, y0, y1 } = geo;
      if (w === 0) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, cv.height / dpr);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ---- La línea, de borde a borde. La onda vive antes de la pantalla. ----
      const angosto = x0 < 120;
      const fin = angosto ? w * 0.74 : x0 - 14;
      const caida = angosto ? w * 0.42 : Math.min(200, x0 * 0.5);
      const tOnda = quieto ? T_QUIETO : t;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        let y = y0;
        if (x < fin) {
          const envolvente = 1 - suave((x - (fin - caida)) / caida);
          const nivel = nivelVoz(tOnda - x / VELOCIDAD);
          if (nivel > 0.001) {
            const onda =
              0.58 * Math.sin(0.061 * x - 8.6 * fase) + 0.3 * Math.sin(0.023 * x - 5.1 * fase + 1.3) + 0.24 * Math.sin(0.127 * x - 13.7 * fase + 0.4);
            y += AMPLITUD * (angosto ? 0.8 : 1) * envolvente * nivel * onda;
          }
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 1.25;
      ctx.setLineDash([]);
      ctx.stroke();

      // ---- El pliegue: los costados y la base del marco. ----
      const alto = y1 - y0;
      const largo = alto - RADIO + (Math.PI * RADIO) / 2 + (x1 - x0) / 2 - RADIO;
      const c = cuadro(t);
      let hasta = largo;
      let pulso = -1;
      if (!quieto) {
        const primera = c.hablando === 0 && c.vuelta <= 0 && t < GUION[0].dur;
        if (primera && c.escuchando) {
          hasta = 0.62 * alto * suave((t - T_INICIO) / (GUION[0].entiende - T_INICIO));
        } else if (primera && c.desdeIdea < 0.9) {
          hasta = 0.62 * alto + (largo - 0.62 * alto) * suave(c.desdeIdea / 0.9);
        } else if (!c.escuchando && c.desdeIdea < 1.3) {
          pulso = suave(c.desdeIdea / 1.3);
        }
      }
      for (const lado of [1, -1] as const) {
        mitad(lado);
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.lineWidth = 1.25;
        ctx.setLineDash([hasta, largo * 2]);
        ctx.lineDashOffset = 0;
        ctx.stroke();
        if (pulso >= 0) {
          const tramo = Math.min(180, largo * 0.25);
          mitad(lado);
          ctx.strokeStyle = `rgba(255,255,255,${0.95 * Math.sin(Math.PI * Math.min(1, pulso * 1.05))})`;
          ctx.lineWidth = 1.75;
          ctx.setLineDash([tramo, largo * 2]);
          ctx.lineDashOffset = -(pulso * (largo + tramo) - tramo);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    };

    const fijo = () => pintar(quieto ? 0 : tSuave.current, quieto ? 0 : performance.now() / 1000);
    medir();
    fijo();

    const alMedir = new ResizeObserver(() => {
      medir();
      fijo();
    });
    alMedir.observe(cv);
    alMedir.observe(m);

    if (!quieto && activo) {
      let antes = performance.now();
      const paso = (ahora: number) => {
        cuadroId = requestAnimationFrame(paso);
        if (document.hidden) return;
        const dt = Math.min(0.1, (ahora - antes) / 1000);
        antes = ahora;
        // Avanza al ritmo real mientras el reloj corre y nunca lo pasa (el reloj frena al usar la slide).
        const meta = reloj.current;
        tSuave.current = meta - tSuave.current > 0.6 ? meta : Math.min(meta + 0.1, tSuave.current + dt);
        pintar(tSuave.current, ahora / 1000);
      };
      cuadroId = requestAnimationFrame(paso);
    }

    return () => {
      cancelAnimationFrame(cuadroId);
      alMedir.disconnect();
    };
  }, [reloj, marco, quieto, activo]);

  return <canvas ref={lienzo} aria-hidden className="pointer-events-none absolute inset-x-0 z-10 w-full" style={{ top: -AIRE, height: `calc(100% + ${AIRE + 2}px)` }} />;
}
