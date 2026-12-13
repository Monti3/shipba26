"use client";

import { useEffect, useRef } from "react";
import estilos from "./Motivo.module.css";

/**
 * El motivo de LiveGuide: el isotipo (núcleo + anillo punteado) como objeto.
 *
 * El núcleo es un disco negro con una luz blanca difusa detrás; el anillo punteado son
 * rayas que crecen con la voz, como un vúmetro circular. En reposo se lee como el logo;
 * hablando, como una voz que está por volverse slide. Es la única luz de la pantalla.
 *
 * - `voz`: una voz simulada (frases con pausas) mueve el anillo y hace respirar la luz.
 * - `espera`: respiración lenta, sin voz (pantallas de espera).
 * - `quieto`: un cuadro fijo (errores, 404).
 *
 * El primer cuadro sale del servidor; con `prefers-reduced-motion` queda fijo. Se pausa
 * fuera de pantalla y con la pestaña oculta.
 */

const N = 72;
const R0 = 133;
const BASE = 9;
const MAX = 58;
const C = 200;

type Modo = "voz" | "espera" | "quieto";

const suave = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Cuánto «se habla» en el instante t (0..1): sílabas dentro de frases, con pausas. */
function envolvente(t: number, modo: Modo) {
  if (modo === "espera") return 0.1 + 0.08 * Math.sin(t * 1.1);
  if (modo === "quieto") return 0.16;
  const frase = suave((Math.sin(t * 0.62) + 0.55) * 1.6);
  const silaba = 0.5 + 0.5 * Math.sin(t * 6.4 + Math.sin(t * 1.7) * 1.3);
  const acento = 0.6 + 0.4 * Math.sin(t * 2.3 + 0.8);
  return frase * (0.25 + 0.75 * silaba * acento);
}

/** Nivel de la raya i (0..1): simétrico a izquierda y derecha, como un espectro. */
function nivel(i: number, t: number, e: number) {
  const k = i <= N / 2 ? i : N - i;
  const forma = 0.5 + 0.5 * Math.sin(k * 0.55 + t * 2.6) * Math.sin(k * 0.21 - t * 1.4 + 1.2);
  const grano = 0.5 + 0.5 * Math.sin(k * 1.9 + t * 5.2);
  return Math.min(1, e * (0.18 + 0.62 * forma + 0.3 * grano * forma));
}

function raya(i: number, v: number) {
  const a = (i / N) * Math.PI * 2 - Math.PI / 2;
  const r1 = R0 + BASE + v * MAX;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x1: (C + cos * R0).toFixed(2),
    y1: (C + sin * R0).toFixed(2),
    x2: (C + cos * r1).toFixed(2),
    y2: (C + sin * r1).toFixed(2),
    o: (0.42 + 0.58 * v).toFixed(2),
  };
}

const T_INICIAL = 2.2;

export function Motivo({ modo = "voz", className = "" }: { modo?: Modo; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const rayas = useRef<(SVGLineElement | null)[]>([]);

  useEffect(() => {
    const el = caja.current;
    if (!el || modo === "quieto") return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cuadro = 0;
    let visible = true;
    let t = T_INICIAL;
    let antes = performance.now();
    let luz = envolvente(t, modo);

    const pintar = (ahora: number) => {
      cuadro = requestAnimationFrame(pintar);
      const dt = Math.min(0.05, (ahora - antes) / 1000);
      antes = ahora;
      t += dt;
      const e = envolvente(t, modo);
      luz += (e - luz) * Math.min(1, dt * 5);
      el.style.setProperty("--luz", luz.toFixed(3));
      for (let i = 0; i < N; i++) {
        const l = rayas.current[i];
        if (!l) continue;
        const r = raya(i, nivel(i, t, e));
        l.setAttribute("x2", r.x2);
        l.setAttribute("y2", r.y2);
        l.setAttribute("stroke-opacity", r.o);
      }
    };
    const andar = () => {
      cancelAnimationFrame(cuadro);
      if (reducido.matches || !visible || document.hidden) return;
      antes = performance.now();
      cuadro = requestAnimationFrame(pintar);
    };
    const ver = new IntersectionObserver(([x]) => {
      visible = x.isIntersecting;
      andar();
    });
    ver.observe(el);
    document.addEventListener("visibilitychange", andar);
    reducido.addEventListener("change", andar);
    return () => {
      cancelAnimationFrame(cuadro);
      ver.disconnect();
      document.removeEventListener("visibilitychange", andar);
      reducido.removeEventListener("change", andar);
    };
  }, [modo]);

  const e0 = envolvente(T_INICIAL, modo);
  return (
    <div ref={caja} aria-hidden className={`${estilos.motivo} ${className}`} style={{ ["--luz" as string]: e0.toFixed(3) }}>
      <span className={estilos.halo} />
      <span className={estilos.corona} />
      <svg viewBox="0 0 400 400" className={estilos.dibujo}>
        <g stroke="#fff" strokeWidth="3" strokeLinecap="round">
          {Array.from({ length: N }, (_, i) => {
            const r = raya(i, nivel(i, T_INICIAL, e0));
            return (
              <line
                key={i}
                ref={(l) => {
                  rayas.current[i] = l;
                }}
                x1={r.x1}
                y1={r.y1}
                x2={r.x2}
                y2={r.y2}
                strokeOpacity={r.o}
              />
            );
          })}
        </g>
        <circle cx={C} cy={C} r="104" fill="#000" />
        <circle cx={C} cy={C} r="104" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1" />
      </svg>
    </div>
  );
}
