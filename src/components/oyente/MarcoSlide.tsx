"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { documentoSlide, htmlBase, PALETA_ACIDO, precargarFuente } from "@/lib/documento";
import type { Slide } from "@/lib/lienzo";
import type { SlidePublicada } from "@/lib/db/tipos-lectura";

/** Base de una slide publicada sin `html_base` guardado: la arma el mismo render del motor, ya sin «generando». */
function baseDe(s: SlidePublicada): string {
  return s.html_base ?? htmlBase({ titulo: s.titulo, idea: s.idea, tema: s.tema, tipo: s.tipo, rica: { estado: "lista" } } as unknown as Slide);
}

/**
 * Una slide publicada, viva: el mismo documento aislado que usa el motor (`documentoSlide`),
 * en un iframe con sandbox «allow-scripts» (origen opaco). Mide 1280×720 y se escala para entrar
 * entera en su caja. Si la interactiva falla en este dispositivo, cae sola a la base.
 */
export function MarcoSlide({ slide }: { slide: SlidePublicada }) {
  const caja = useRef<HTMLDivElement>(null);
  const [esc, setEsc] = useState(0);
  const [fuente, setFuente] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [cargada, setCargada] = useState<string | null>(null);

  const rica = Boolean(slide.html_rica) && fallo !== slide.id;
  const token = `${slide.id}:${rica ? "rica" : "base"}:pub`;

  useEffect(() => {
    let vivo = true;
    precargarFuente().then(() => vivo && setFuente(true));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setEsc(Math.min(e.contentRect.width / 1280, e.contentRect.height / 720)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!rica) return;
    const oir = (e: MessageEvent) => {
      const d = e.data as { lg?: boolean; token?: string; tipo?: string } | null;
      if (d?.lg && d.token === token && d.tipo === "error") setFallo(slide.id);
    };
    window.addEventListener("message", oir);
    return () => window.removeEventListener("message", oir);
  }, [rica, token, slide.id]);

  const doc = useMemo(
    () => (fuente ? documentoSlide(rica ? slide.html_rica! : baseDe(slide), PALETA_ACIDO, token) : null),
    [fuente, rica, slide, token],
  );

  return (
    <div ref={caja} className="relative h-full w-full overflow-hidden bg-[#05060A]">
      {doc && esc > 0 && (
        <iframe
          key={token}
          title={`${slide.titulo}${rica ? " (interactiva)" : ""}`}
          srcDoc={doc}
          sandbox="allow-scripts"
          onLoad={() => setCargada(token)}
          className="absolute top-1/2 left-1/2 border-0 transition-opacity duration-500"
          style={{ width: 1280, height: 720, transform: `translate(-50%, -50%) scale(${esc})`, opacity: cargada === token ? 1 : 0 }}
        />
      )}
    </div>
  );
}
