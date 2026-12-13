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

  const id = estado.actual;
  const slide = id ? estado.slides[id] : null;

  return (
    <div ref={caja} className="absolute inset-0 grid place-items-center overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        {slide && escala > 0 && (
          <motion.div
            key={slide.id}
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.01 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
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
