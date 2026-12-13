"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useContext, useMemo, useState } from "react";
import type { Brief } from "@/lib/brief";
import { documentoSlide, htmlBase } from "@/lib/documento";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { PoliticaVisual } from "./estudio/politicaVisual";
import { MarcoBase } from "./MarcoBase";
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

/** Etiqueta de la slide sobre el nodo (solo en el lienzo, no en la proyección). */
function Etiqueta({ slide }: { slide: Slide }) {
  const { rica } = slide;
  return (
    <div className="absolute -top-12 left-1 flex items-center gap-3 text-[18px] font-medium text-[var(--lg-lavanda)]">
      <span className="rounded-full border border-current/40 px-3 py-0.5 text-[14px] uppercase tracking-[0.16em]">
        {slide.tipo}
      </span>
      <span className="text-[var(--lg-papel)]/70">{slide.tema}</span>
      {rica.estado === "lista" && <span className="text-[var(--lg-violeta)]">● interactiva</span>}
      {rica.estado === "fallo" && <span className="text-[var(--lg-papel)]/40">rica falló · queda la base</span>}
    </div>
  );
}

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
  return (
    <div className="relative" style={{ width: SLIDE_W, height: SLIDE_H }}>
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <Handle type="source" position={Position.Right} className="!opacity-0" />
      <Etiqueta slide={data.slide} />
      <SlideVista {...data} />
    </div>
  );
}

/**
 * La slide en sí (base, dibujo progresivo y rica), de SLIDE_W×SLIDE_H, sin depender de React Flow.
 * La usan el nodo del lienzo y la proyección del vivo. `proyeccion` quita el marco de «actual».
 */
export function SlideVista({
  slide,
  paleta,
  actual,
  interactiva,
  parcial,
  fuenteLista,
  proyeccion = false,
}: DatosSlide & { proyeccion?: boolean }) {
  const { rica } = slide;
  const { v2 } = useContext(PoliticaVisual);

  const htmlDeBase = useMemo(
    () => htmlBase(slide, v2),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide.id, slide.versionBase, slide.rica.estado, v2],
  );
  const docRica = useMemo(
    () => (rica.html ? documentoSlide(rica.html, paleta, `${slide.id}:rica:${rica.version}`, false, { kitPublico: v2 }) : null),
    [rica.html, rica.version, slide.id, paleta, v2],
  );
  const ricaVisible = rica.estado === "lista";
  // Dibujo progresivo: hay una vista previa de la slide interactiva en pantalla.
  const [dibujando, setDibujando] = useState(false);

  const ultimaLinea = parcial ? (parcial.trimEnd().split("\n").pop() ?? "").trim() : "";

  return (
    <div className="relative" style={{ width: SLIDE_W, height: SLIDE_H }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={`absolute inset-0 overflow-hidden rounded-[18px] bg-[var(--lg-tinta)] ${
          interactiva ? "nodrag nopan nowheel" : ""
        }`}
        style={{
          boxShadow: proyeccion
            ? "0 0 0 1px rgba(245,244,242,.10)"
            : actual
              ? "0 0 0 1px rgb(212 255 58 / .45), 0 30px 80px -30px rgb(0 0 0 / .7)"
              : "0 0 0 1px rgba(245,244,242,.12)",
        }}
      >
        <MarcoBase
          html={htmlDeBase}
          slideId={slide.id}
          paleta={paleta}
          fuente={fuenteLista}
          kitPublico={v2}
          titulo={slide.titulo}
          className="pointer-events-none absolute left-0 top-0 border-0"
          style={{
            width: 1280,
            height: 720,
            transform: `scale(${ESCALA})`,
            transformOrigin: "top left",
            opacity: ricaVisible ? 0 : 1,
            transition: "opacity 700ms ease",
          }}
        />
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

        {/* Generando: discreto. El dibujo progresivo es el espectáculo; el código, una línea tenue. */}
        {(rica.estado === "generando" || rica.estado === "probando") && !proyeccion && (
          <div className="pointer-events-none absolute right-5 bottom-5 flex max-w-[360px] items-center gap-2.5 rounded-full bg-black/55 py-1.5 pr-4 pl-2 backdrop-blur">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="shrink-0 animate-[spin_6s_linear_infinite] text-[var(--lg-violeta)]" aria-hidden>
              <circle cx="12" cy="12" r="8.5" strokeDasharray="2 3" />
              <circle cx="12" cy="12" r="3.5" />
            </svg>
            <span className="shrink-0 text-[13px] text-[var(--lg-papel)]/85">
              {rica.estado === "generando" ? (rica.intentos > 1 ? "Reintentando" : "Generando") : "Probando"}
            </span>
            {!dibujando && ultimaLinea && (
              <span className="truncate font-mono text-[10px] text-[var(--lg-papel)]/35">{ultimaLinea}</span>
            )}
          </div>
        )}

        {interactiva && ricaVisible && !proyeccion && (
          <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1 text-[13px] text-[var(--lg-papel)]">
            Modo interactivo · tocá fuera de la slide para salir
          </div>
        )}
      </motion.div>
    </div>
  );
}

export const SlideNode = memo(SlideNodeBase);
