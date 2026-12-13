"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useMemo, useState } from "react";
import type { Brief } from "@/lib/brief";
import { documentoSlide, htmlBase } from "@/lib/documento";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { VistaPrevia } from "./VistaPrevia";

export type DatosSlide = {
  slide: Slide;
  paleta: Brief["paleta"];
  actual: boolean;
  interactiva: boolean;
  parcial: string | null;
  fuenteLista: boolean;
};
export type NodoSlide = Node<DatosSlide, "slide">;

const ESCALA = SLIDE_W / 1280;

/** iframe aislado de 1280×720 escalado al tamaño del nodo. Solo se recarga si cambia el documento. */
const Marco = memo(function Marco({
  srcDoc,
  visible,
  interactiva,
  titulo,
}: {
  srcDoc: string;
  visible: boolean;
  interactiva: boolean;
  titulo: string;
}) {
  return (
    <iframe
      title={titulo}
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      className="absolute left-0 top-0 border-0"
      style={{
        width: 1280,
        height: 720,
        transform: `scale(${ESCALA})`,
        transformOrigin: "top left",
        opacity: visible ? 1 : 0,
        transition: "opacity 700ms ease",
        pointerEvents: interactiva && visible ? "auto" : "none",
      }}
    />
  );
});

function SlideNodeBase({ data }: NodeProps<NodoSlide>) {
  const { slide, paleta, actual, interactiva, parcial, fuenteLista } = data;
  const { rica } = slide;

  const docBase = useMemo(
    () => documentoSlide(htmlBase(slide), paleta, `${slide.id}:base:${slide.versionBase}`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide.id, slide.versionBase, paleta, fuenteLista],
  );
  const docRica = useMemo(
    () => (rica.html ? documentoSlide(rica.html, paleta, `${slide.id}:rica:${rica.version}`) : null),
    [rica.html, rica.version, slide.id, paleta],
  );
  const ricaVisible = rica.estado === "lista";
  // Dibujo progresivo: hay una vista previa de la slide interactiva en pantalla.
  const [dibujando, setDibujando] = useState(false);

  const lineas = parcial ? parcial.split("\n").slice(-12).join("\n") : "";

  return (
    <div className="relative" style={{ width: SLIDE_W, height: SLIDE_H }}>
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <Handle type="source" position={Position.Right} className="!opacity-0" />

      <div className="absolute -top-12 left-1 flex items-center gap-3 text-[18px] font-medium text-[var(--lg-lavanda)]">
        <span className="rounded-full border border-current/40 px-3 py-0.5 text-[14px] uppercase tracking-[0.16em]">
          {slide.tipo}
        </span>
        <span className="text-[var(--lg-papel)]/70">{slide.tema}</span>
        {rica.estado === "lista" && <span className="text-[var(--lg-violeta)]">● interactiva</span>}
        {rica.estado === "fallo" && <span className="text-[var(--lg-papel)]/40">rica falló · queda la base</span>}
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={`absolute inset-0 overflow-hidden rounded-[18px] bg-[var(--lg-tinta)] ${
          interactiva ? "nodrag nopan nowheel" : ""
        }`}
        style={{
          boxShadow: actual
            ? "0 0 0 3px var(--lg-violeta), 0 30px 80px -20px rgba(132,85,255,.45)"
            : "0 0 0 1px rgba(245,244,242,.12)",
        }}
      >
        <Marco srcDoc={docBase} visible={!ricaVisible} interactiva={false} titulo={slide.titulo} />
        {/* La slide interactiva se va dibujando mientras llega el código */}
        {(rica.estado === "generando" || rica.estado === "probando" || rica.estado === "lista") && (
          <VistaPrevia
            key={`${slide.id}:${rica.version}`}
            id={slide.id}
            version={rica.version}
            estado={rica.estado}
            parcial={parcial}
            paleta={paleta}
            titulo={slide.titulo}
            alCambiar={setDibujando}
          />
        )}
        {docRica && (
          <Marco
            srcDoc={docRica}
            visible={ricaVisible}
            interactiva={interactiva}
            titulo={`${slide.titulo} (interactiva)`}
          />
        )}

        {/* El «flash» cuando la slide rica reemplaza a la base */}
        <AnimatePresence>
          {ricaVisible && (
            <motion.div
              key={`flash-${rica.version}`}
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              className="pointer-events-none absolute inset-0 bg-[var(--lg-lavanda)] mix-blend-screen"
            />
          )}
        </AnimatePresence>

        {/* Código vivo escribiéndose */}
        {(rica.estado === "generando" || rica.estado === "probando") && (
          <div className="pointer-events-none absolute bottom-5 right-5 w-[400px] rounded-xl border border-[var(--lg-violeta)]/50 bg-black/75 p-4 font-mono text-[11px] leading-[1.35] text-[var(--lg-lavanda)] backdrop-blur">
            <div className="mb-2 flex items-center gap-2 font-sans text-[13px] font-medium text-[var(--lg-papel)]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--lg-violeta)]" />
              {rica.estado === "generando"
                ? `Escribiendo slide interactiva${rica.intentos > 1 ? " (reintento)" : ""}…`
                : "Probando que no rompa…"}
            </div>
            {/* Con la slide ya dibujándose, el código ocupa menos para no taparla. */}
            <pre
              className={`${dibujando ? "h-[60px]" : "h-[170px]"} overflow-hidden whitespace-pre-wrap break-all opacity-80`}
            >
              {dibujando ? lineas.split("\n").slice(-4).join("\n") : lineas}
            </pre>
          </div>
        )}

        {interactiva && ricaVisible && (
          <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1 text-[13px] text-[var(--lg-papel)]">
            Modo interactivo · tocá fuera de la slide para salir
          </div>
        )}
      </motion.div>
    </div>
  );
}

export const SlideNode = memo(SlideNodeBase);
