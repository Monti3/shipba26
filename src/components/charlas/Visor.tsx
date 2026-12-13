"use client";

import { useEffect, useState } from "react";
import type { Paleta, SlideGuardada } from "@/core";
import { Cerrar, Chevron, Generado } from "@/design/icons";
import { VistaSlideGuardada } from "./SlideGuardada";

type Props = {
  slides: SlideGuardada[];
  indice: number;
  paleta: Paleta | null;
  fuentes: boolean;
  alCambiar: (indice: number) => void;
  alCerrar: () => void;
};

/**
 * Una slide en grande. Si tiene versión interactiva se abre esa y se puede tocar;
 * ← → pasan de slide, Esc cierra.
 */
export function Visor({ slides, indice, paleta, fuentes, alCambiar, alCerrar }: Props) {
  const slide = slides[indice];
  const [verBase, setVerBase] = useState(false);
  const hayRica = Boolean(slide?.htmlRica);
  const ir = (d: number) => {
    const n = indice + d;
    if (n < 0 || n >= slides.length) return;
    setVerBase(false);
    alCambiar(n);
  };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") alCerrar();
      if (e.key === "ArrowRight") ir(1);
      if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", tecla);
    const previo = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.documentElement.style.overflow = previo;
    };
    // `ir` cambia con el índice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, slides.length]);

  if (!slide) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={`Slide ${indice + 1} de ${slides.length}: ${slide.titulo ?? ""}`} className="fixed inset-0 z-50 flex flex-col bg-noche">
      <div className="flex shrink-0 items-center gap-3 px-3 pb-2 md:px-6" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
        <span className="dato shrink-0 text-tinta-2">
          {String(indice + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}
        </span>
        <p className="min-w-0 flex-1 truncate text-[15px] text-tinta md:text-[16px]">{slide.titulo}</p>
        {hayRica && (
          <div role="group" aria-label="Versión de la slide" className="hidden shrink-0 gap-1.5 sm:flex">
            <button type="button" aria-pressed={!verBase} onClick={() => setVerBase(false)} className="boton boton-ch gap-2">
              <Generado size={15} />
              Interactiva
            </button>
            <button type="button" aria-pressed={verBase} onClick={() => setVerBase(true)} className="boton boton-ch">
              Base
            </button>
          </div>
        )}
        <button type="button" onClick={alCerrar} aria-label="Cerrar la slide" className="boton boton-ch boton-icono shrink-0">
          <Cerrar size={17} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 px-2 md:gap-4 md:px-6">
        <button type="button" onClick={() => ir(-1)} disabled={indice === 0} aria-label="Slide anterior" className="boton boton-icono shrink-0 max-md:hidden">
          <Chevron size={18} className="rotate-180" />
        </button>
        {/* El ancho se limita por alto: la slide entra entera, 16:9, sin recortes. */}
        <div className="w-full overflow-hidden rounded-[14px] border border-linea md:rounded-[20px]" style={{ maxWidth: "calc((100dvh - 190px) * 16 / 9)" }}>
          <VistaSlideGuardada key={`${slide.id}:${verBase}`} slide={slide} paleta={paleta} capa={verBase ? "base" : "rica"} interactiva fuentes={fuentes} />
        </div>
        <button type="button" onClick={() => ir(1)} disabled={indice === slides.length - 1} aria-label="Slide siguiente" className="boton boton-icono shrink-0 max-md:hidden">
          <Chevron size={18} />
        </button>
      </div>

      <div className="shrink-0 px-4 pt-3 md:px-6" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>
        <p className="mx-auto line-clamp-2 min-h-[2.8em] max-w-[72ch] text-center text-[15px] leading-snug text-tinta-2">{slide.idea}</p>
        <div className="mt-3 flex items-center justify-center gap-2 md:hidden">
          <button type="button" onClick={() => ir(-1)} disabled={indice === 0} aria-label="Slide anterior" className="boton boton-icono">
            <Chevron size={18} className="rotate-180" />
          </button>
          {hayRica && (
            <button type="button" aria-pressed={!verBase} onClick={() => setVerBase((v) => !v)} className="boton gap-2 px-4 sm:hidden">
              <Generado size={15} />
              Interactiva
            </button>
          )}
          <button type="button" onClick={() => ir(1)} disabled={indice === slides.length - 1} aria-label="Slide siguiente" className="boton boton-icono">
            <Chevron size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
