"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Brief } from "@/lib/brief";
import { SLIDE_H, SLIDE_W, type EstadoLienzo } from "@/lib/lienzo";
import { SlideVista } from "../SlideNode";

/** Aire mínimo entre la slide y los bordes del escenario, en px de pantalla. */
const MARGEN = 28;

/**
 * Proyección del vivo («Tablero total»): la slide actual, entera y centrada en 16:9,
 * escalada para entrar en el escenario con margen fijo. Nunca se corta ni asoma la vecina.
 * La anterior se va y la nueva entra con un fundido corto.
 */
export function Proyeccion({
  estado,
  paleta,
  parciales,
  fuenteLista,
  margen = MARGEN,
  aSangre = false,
}: {
  estado: EstadoLienzo;
  paleta: Brief["paleta"];
  parciales: Record<string, string>;
  fuenteLista: boolean;
  /** Aire alrededor de la slide. En celular se achica: cada píxel de ancho cuenta. */
  margen?: number;
  /** Modo presentación: la slide llena la pantalla, sin esquinas redondeadas ni filete. */
  aSangre?: boolean;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => {
      const w = Math.max(0, el.clientWidth - margen * 2);
      const h = Math.max(0, el.clientHeight - margen * 2);
      setEscala(Math.min(w / SLIDE_W, h / SLIDE_H));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [margen]);

  const id = useConPermanencia(estado.actual);
  const slide = id ? estado.slides[id] : null;

  return (
    <div ref={caja} className="absolute inset-0 grid place-items-center overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        {slide && escala > 0 && (
          <motion.div
            key={slide.id}
            // Como pasar de página: la que sale se corre a la izquierda y se desenfoca; la nueva llega
            // desde la derecha y se enfoca. Largo y con freno suave: nunca un corte seco.
            initial={{ opacity: 0, x: 56, scale: 0.97, filter: "blur(14px)" }}
            animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: -56, scale: 0.97, filter: "blur(12px)", transition: { duration: 0.55, ease: [0.4, 0, 1, 1] } }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="col-start-1 row-start-1"
            style={{ width: SLIDE_W * escala, height: SLIDE_H * escala }}
          >
            <div style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${escala})`, transformOrigin: "top left" }}>
              <SlideVista
                slide={slide}
                paleta={paleta}
                actual
                interactiva
                parcial={parciales[slide.id] ?? null}
                fuenteLista={fuenteLista}
                proyeccion
                aSangre={aSangre}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Lo mínimo que una slide se queda en pantalla antes de dejar pasar a la siguiente. */
export const PERMANENCIA_MS = 7000;

/**
 * Si el motor trae la siguiente slide enseguida (la anterior llegó tarde), la que está en pantalla
 * no se va al segundo: se queda hasta cumplir PERMANENCIA_MS y recién ahí pasa, con su transición.
 * Si mientras tanto llegan varias, se salta directo a la última.
 */
function useConPermanencia(actual: string | null): string | null {
  const [mostrada, setMostrada] = useState(actual);
  const desde = useRef(0);
  useEffect(() => {
    if (actual === mostrada) return;
    const falta = mostrada === null ? 0 : PERMANENCIA_MS - (performance.now() - desde.current);
    const t = setTimeout(() => {
      desde.current = performance.now();
      setMostrada(actual);
    }, Math.max(0, falta));
    return () => clearTimeout(t);
  }, [actual, mostrada]);
  return mostrada;
}
