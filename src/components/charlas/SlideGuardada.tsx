"use client";

import { memo, useEffect, useMemo, useState } from "react";
import type { Paleta, SlideGuardada } from "@/core";
import { documentoSlide, PALETA_ACIDO, precargarFuente } from "@/lib/documento";
import { useAncho } from "./comun";

/** Las tipografías van embebidas en cada slide: se cargan una vez por pestaña. */
export function useFuentesDeSlide() {
  const [listas, setListas] = useState(false);
  useEffect(() => {
    let vigente = true;
    void precargarFuente().then(() => vigente && setListas(true));
    return () => {
      vigente = false;
    };
  }, []);
  return listas;
}

/**
 * Una slide guardada, dibujada en su iframe aislado y escalada al ancho disponible (16:9).
 * `capa`: «base» es la lámina quieta; «rica» corre el código interactivo si la slide lo tiene.
 */
export const VistaSlideGuardada = memo(function VistaSlideGuardada({
  slide,
  paleta,
  capa,
  interactiva = false,
  fuentes,
}: {
  slide: SlideGuardada;
  paleta: Paleta | null;
  capa: "base" | "rica";
  /** Deja pasar el mouse y el dedo a la slide. */
  interactiva?: boolean;
  fuentes: boolean;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const rica = capa === "rica" && Boolean(slide.htmlRica);
  const fragmento = rica ? slide.htmlRica : slide.htmlBase;
  const doc = useMemo(
    () => (fuentes && fragmento ? documentoSlide(fragmento, paleta ?? PALETA_ACIDO, `${slide.id}:${rica ? "rica" : "base"}:1`) : null),
    [fuentes, fragmento, paleta, slide.id, rica],
  );
  const titulo = slide.titulo ?? "Slide";

  return (
    <div ref={ref} className="relative aspect-video w-full overflow-hidden bg-noche-2">
      {doc && ancho > 0 ? (
        <iframe
          title={rica ? `${titulo} (interactiva)` : titulo}
          srcDoc={doc}
          sandbox="allow-scripts"
          loading="lazy"
          className="absolute top-0 left-0 border-0"
          style={{ width: 1280, height: 720, transform: `scale(${ancho / 1280})`, transformOrigin: "top left", pointerEvents: interactiva ? "auto" : "none" }}
        />
      ) : (
        !fragmento && <p className="absolute inset-0 grid place-items-center px-6 text-center text-[15px] text-tinta-2">{titulo}</p>
      )}
    </div>
  );
});
