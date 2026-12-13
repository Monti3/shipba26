"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { motion } from "motion/react";
import { memo, useContext, useEffect, useMemo } from "react";
import type { Brief } from "@/lib/brief";
import { documentoSlide, htmlBase } from "@/lib/documento";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { metricas } from "@/lib/metricas";
import { cambiosDeRica } from "@/lib/piezas";
import { PoliticaVisual } from "./estudio/politicaVisual";
import { useMarcoVivo } from "./useMarcoVivo";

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

/** Lo que tarda la slide interactiva en aparecer sobre el boceto. */
const FUNDIDO_MS = 900;

/**
 * iframe aislado de 1280×720 escalado al tamaño del nodo. Solo se recarga si cambia el documento;
 * los `cambios` se aplican sobre lo que ya se ve.
 */
const Marco = memo(function Marco({
  srcDoc,
  cambios,
  visible,
  interactiva,
  titulo,
}: {
  srcDoc: string;
  cambios: object | null;
  visible: boolean;
  interactiva: boolean;
  titulo: string;
}) {
  const { marco, alCargar } = useMarcoVivo(cambios);
  return (
    <iframe
      ref={marco}
      onLoad={alCargar}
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
        // La que se va espera abajo, entera, a que la nueva termine de aparecer: no hay bajón en el medio.
        transition: `opacity ${visible ? FUNDIDO_MS : 0}ms ease ${visible ? 0 : FUNDIDO_MS}ms`,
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
  sinSumas = false,
  aSangre = false,
}: DatosSlide & { proyeccion?: boolean; aSangre?: boolean; /** Sin lo que la charla sumó en vivo (revisión después de la charla: la slide limpia). */ sinSumas?: boolean }) {
  const { rica } = slide;
  const { v2 } = useContext(PoliticaVisual);

  // El documento se arma una sola vez; después la slide crece con `cambios`, sin recargarse.
  const base = useMemo(() => htmlBase(slide, v2), [slide, v2]);
  const token = `${slide.id}:base:${slide.versionBase}`;
  const docBase = useMemo(
    () => documentoSlide(base, paleta, token, false, { kitPublico: v2 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide.id, paleta, fuenteLista, v2],
  );
  const cambiosBase = useMemo(() => ({ lgBase: base, lgToken: token }), [base, token]);
  const docRica = useMemo(
    () => (rica.html ? documentoSlide(rica.html, paleta, `${slide.id}:rica:${rica.version}`, false, { kitPublico: v2 }) : null),
    [rica.html, rica.version, slide.id, paleta, v2],
  );
  const ricaVisible = rica.estado === "lista";
  useEffect(() => {
    if (ricaVisible) metricas.dibujo(slide.id);
  }, [ricaVisible, slide.id]);

  // Lo que la charla sumó después de pedir la interactiva se agrega sobre ella: texto y pieza 3D.
  const suma = useMemo(() => (ricaVisible && !sinSumas ? cambiosDeRica(slide) : null), [ricaVisible, slide, sinSumas]);

  const ultimaLinea = parcial ? (parcial.trimEnd().split("\n").pop() ?? "").trim() : "";

  return (
    <div className="relative" style={{ width: SLIDE_W, height: SLIDE_H }}>
      <motion.div
        // En la proyección ya la trae su propio fundido.
        initial={proyeccion ? false : { opacity: 0, scale: 0.94, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={`absolute inset-0 overflow-hidden bg-[var(--lg-tinta)] ${aSangre ? "" : "rounded-[18px]"} ${
          interactiva ? "nodrag nopan nowheel" : ""
        }`}
        style={{
          boxShadow: aSangre
            ? "none"
            : proyeccion
              ? "0 0 0 1px rgba(245,244,242,.10)"
            : actual
              ? "0 0 0 1px rgb(212 255 58 / .45), 0 30px 80px -30px rgb(0 0 0 / .7)"
              : "0 0 0 1px rgba(245,244,242,.12)",
        }}
      >
        <Marco srcDoc={docBase} cambios={cambiosBase} visible={!ricaVisible} interactiva={false} titulo={slide.titulo} />
        {/* Entra una sola vez, ya terminada: el boceto sostiene la espera. */}
        {docRica && (
          <Marco
            srcDoc={docRica}
            cambios={suma}
            visible={ricaVisible}
            interactiva={interactiva}
            titulo={`${slide.titulo} (interactiva)`}
          />
        )}

        {/* Generando: discreto. El boceto es el espectáculo; el código, una línea tenue. */}
        {(rica.estado === "generando" || rica.estado === "probando") && !proyeccion && (
          <div className="pointer-events-none absolute right-5 bottom-5 flex max-w-[360px] items-center gap-2.5 rounded-full bg-black/55 py-1.5 pr-4 pl-2 backdrop-blur">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="shrink-0 animate-[spin_6s_linear_infinite] text-[var(--lg-violeta)]" aria-hidden>
              <circle cx="12" cy="12" r="8.5" strokeDasharray="2 3" />
              <circle cx="12" cy="12" r="3.5" />
            </svg>
            <span className="shrink-0 text-[13px] text-[var(--lg-papel)]/85">
              {rica.estado === "generando" ? (rica.intentos > 1 ? "Reintentando" : "Generando") : "Probando"}
            </span>
            {ultimaLinea && (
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
