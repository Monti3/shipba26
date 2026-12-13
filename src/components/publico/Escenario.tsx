"use client";

import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Generado } from "@/design/icons";
import { documentoSlide, htmlBase } from "@/lib/documento";
import type { Slide } from "@/lib/lienzo";
import type { LienzoPublico, SlidePublica, Subtitulo } from "@/lib/publico";
import { cambiosDeRica } from "@/lib/piezas";
import { useMarcoVivo } from "../useMarcoVivo";
import { Cerrar, Expandir, Girar } from "./iconos";

type Paleta = LienzoPublico["paleta"];

export const ricaLista = (s: SlidePublica) => s.rica.estado === "lista" && Boolean(s.rica.html);
const armandoRica = (s: SlidePublica) => s.rica.estado === "generando" || s.rica.estado === "probando";

/** Documento aislado de la slide (el mismo que ve el estudio): la rica si está lista, si no la base. */
function useDocumento(slide: SlidePublica, paleta: Paleta, fuente: boolean, forzarBase = false) {
  const rica = !forzarBase && ricaLista(slide);
  const base = useMemo(() => (rica ? "" : htmlBase(slide as unknown as Slide)), [rica, slide]);
  // La base crece sin recargarse: lo nuevo viaja en `cambios`.
  const cambios = useMemo(() => (rica ? cambiosDeRica(slide) : { lgBase: base }), [rica, base, slide]);
  const doc = useMemo(
    () =>
      rica
        ? documentoSlide(slide.rica.html!, paleta, `${slide.id}:rica:${slide.rica.version}`)
        : documentoSlide(base, paleta, `${slide.id}:base:0`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide.id, slide.rica.version, rica, paleta, fuente],
  );
  return { doc, cambios, clave: `${slide.id}-${rica ? `r${slide.rica.version}` : "b"}` };
}

/** iframe de 1280×720 que entra entero en su caja (contain), centrado. Tocable. */
const Marco = memo(function Marco({ doc, clave, titulo, cambios }: { doc: string; clave: string; titulo: string; cambios: object | null }) {
  const { marco, alCargar } = useMarcoVivo(cambios);
  const caja = useRef<HTMLDivElement>(null);
  const [esc, setEsc] = useState(0);
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setEsc(Math.min(e.contentRect.width / 1280, e.contentRect.height / 720)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className="relative h-full w-full overflow-hidden">
      {esc > 0 && (
        <iframe
          key={clave}
          title={titulo}
          srcDoc={doc}
          sandbox="allow-scripts"
          ref={marco}
          onLoad={() => {
            setCargado(true);
            alCargar();
          }}
          className="absolute top-1/2 left-1/2 border-0 transition-opacity duration-500"
          style={{
            width: 1280,
            height: 720,
            transform: `translate(-50%, -50%) scale(${esc})`,
            opacity: cargado ? 1 : 0,
          }}
        />
      )}
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Slide en vertical                                                   */
/* ------------------------------------------------------------------ */

/**
 * Decisión: la slide base está pensada para 16:9; escalada a 390 px de ancho sus textos
 * quedan en 8 px. Entonces en vertical se rearma con los mismos datos (título, idea, puntos,
 * dato) y la paleta de la charla: se lee de lejos y no se recorta nada. La rica (3D, 2D
 * interactiva) es código pensado para 1280×720: va entera y tocable a todo el ancho, y con
 * «Ver en grande» (o girando el celular) pasa a pantalla completa apaisada.
 */
export function SlideVertical({
  slide,
  paleta,
  fuente,
  alExpandir,
}: {
  slide: SlidePublica;
  paleta: Paleta;
  fuente: boolean;
  alExpandir: () => void;
}) {
  const rica = ricaLista(slide);
  const { doc, clave, cambios } = useDocumento(slide, paleta, fuente);
  const tituloLargo = slide.titulo.length > 42;
  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-[28px]"
      style={{ background: paleta.fondo, color: paleta.texto, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${paleta.texto} 10%, transparent)` }}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-6 pt-6 pb-8 [mask-image:linear-gradient(to_bottom,black_calc(100%-36px),transparent)] [scrollbar-width:none]">
        <div className="flex items-start justify-between gap-4">
          <p className="dato pt-1.5" style={{ color: paleta.acento2 }}>
            {slide.tema} · {slide.tipo}
          </p>
          <button
            type="button"
            onClick={alExpandir}
            aria-label="Ver la slide en grande"
            className="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full"
            style={{ background: `color-mix(in srgb, ${paleta.texto} 8%, transparent)` }}
          >
            <Expandir size={18} />
          </button>
        </div>

        <h2
          className={`mt-3 font-normal tracking-[-0.035em] text-balance ${rica ? "text-[26px] leading-[1.08]" : tituloLargo ? "text-[30px] leading-[1.05]" : "text-[38px] leading-[1.0]"}`}
        >
          {slide.titulo}
        </h2>

        {rica && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="relative -mx-6 mt-5 aspect-video shrink-0"
          >
            <Marco doc={doc} clave={clave} cambios={cambios} titulo={`${slide.titulo} (interactiva)`} />
            <button
              type="button"
              onClick={alExpandir}
              className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-noche/70 px-3 py-1.5 text-[12px] text-tinta backdrop-blur-md"
            >
              <Girar size={16} />
              Ver en grande
            </button>
          </motion.div>
        )}
        {rica && (
          <p className="dato mt-3 flex items-center gap-1.5" style={{ color: paleta.acento2 }}>
            <Generado size={14} /> Interactiva · tocala, arrastrala
          </p>
        )}

        {slide.idea && (
          <p className={`mt-4 leading-[1.4] ${rica ? "text-[16px]" : "text-[18px]"}`} style={{ color: `color-mix(in srgb, ${paleta.texto} 76%, transparent)` }}>
            {slide.idea}
          </p>
        )}

        {slide.puntos.length > 0 && (
          <ul className="mt-5 grid gap-3">
            {slide.puntos.map((p, i) => (
              <motion.li
                key={`${i}-${p}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.08, duration: 0.4 }}
                className="relative pl-6 text-[16px] leading-[1.35]"
              >
                <span className="absolute top-[0.62em] left-0 h-[2px] w-3.5" style={{ background: paleta.acento }} />
                {p}
              </motion.li>
            ))}
          </ul>
        )}

        {slide.dato && (
          <div className="mt-6 border-l-[3px] pl-4" style={{ borderColor: paleta.acento }}>
            <p className="text-[52px] leading-[0.95] font-semibold tracking-[-0.03em]" style={{ color: paleta.acento2 }}>
              {slide.dato.valor}
            </p>
            <p className="mt-2 text-[15px] leading-snug">{slide.dato.etiqueta}</p>
          </div>
        )}
      </div>

      <AnimatePresence>
        {armandoRica(slide) && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex shrink-0 items-center gap-2 px-6 pb-5"
            style={{ color: paleta.acento2 }}
          >
            <Generado size={16} className="animate-[spin_4s_linear_infinite]" />
            <span className="dato">Armando la versión interactiva…</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla completa apaisada                                          */
/* ------------------------------------------------------------------ */

function useTamano() {
  const [t, setT] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const medir = () => setT({ w: window.innerWidth, h: window.innerHeight });
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);
  return t;
}

/** El celular está acostado (o es una pantalla ancha y baja): la slide va sola, a pantalla completa. */
export function useApaisado() {
  const { w, h } = useTamano();
  return w > h && h < 560;
}

/**
 * La slide en 16:9 ocupando toda la pantalla. Si el celular está parado, se gira 90°:
 * el público acuesta el celular sin depender del bloqueo de rotación.
 */
export function Inmersivo({
  slide,
  paleta,
  fuente,
  sub,
  arriba,
  alCerrar,
}: {
  slide: SlidePublica;
  paleta: Paleta;
  fuente: boolean;
  sub: Subtitulo | null;
  arriba?: ReactNode;
  alCerrar?: () => void;
}) {
  const { w, h } = useTamano();
  const { doc, clave, cambios } = useDocumento(slide, paleta, fuente);
  const girar = h > w;
  const ancho = girar ? h : w;
  const alto = girar ? w : h;
  if (!w) return null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 overflow-hidden"
      style={{ background: paleta.fondo }}
      role="dialog"
      aria-label={`${slide.titulo}, en grande`}
    >
      <div
        className="absolute top-1/2 left-1/2"
        style={{ width: ancho, height: alto, transform: `translate(-50%, -50%) rotate(${girar ? 90 : 0}deg)` }}
      >
        <Marco doc={doc} clave={clave} cambios={cambios} titulo={slide.titulo} />

        <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2">
          <div className="pointer-events-auto">{arriba}</div>
          {alCerrar && (
            <button type="button" onClick={alCerrar} aria-label="Cerrar" className="glass-oscuro pointer-events-auto grid size-11 place-items-center rounded-full text-tinta">
              <Cerrar size={20} />
            </button>
          )}
        </div>

        {sub && (sub.final || sub.parcial) && (
          <div className="glass-oscuro pointer-events-none absolute right-4 bottom-4 w-[min(46%,520px)] rounded-2xl px-4 py-2.5">
            <Subtitulos sub={sub} className="text-[15px]" />
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Subtítulos                                                          */
/* ------------------------------------------------------------------ */

/** Dos líneas como mucho, pegadas abajo: lo último que dijo, lo que está diciendo en blanco. */
export function Subtitulos({ sub, className = "" }: { sub: Subtitulo; className?: string }) {
  return (
    <div className={`flex h-[2.8em] flex-col justify-end overflow-hidden leading-[1.4] ${className}`} aria-live="polite">
      <p>
        <span className="text-tinta-2">{sub.final} </span>
        <span className="text-tinta">{sub.parcial}</span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Barra de ideas (tipo historias)                                     */
/* ------------------------------------------------------------------ */

export function BarraIdeas({
  orden,
  vista,
  actual,
  enVivo,
  alElegir,
}: {
  orden: string[];
  vista: string | null;
  actual: string | null;
  enVivo: boolean;
  alElegir: (id: string) => void;
}) {
  const iVista = vista ? orden.indexOf(vista) : -1;
  return (
    <div className="flex h-5 items-center gap-1" role="tablist" aria-label="Ideas de la charla">
      {orden.map((id, i) => {
        const esVivo = enVivo && id === actual;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === vista}
            aria-label={`Idea ${i + 1}${esVivo ? ", en vivo" : ""}`}
            onClick={() => alElegir(id)}
            className="flex h-full flex-1 items-center"
          >
            <motion.span
              layout
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className={`block h-[3px] w-full origin-left rounded-full ${
                id === vista ? (esVivo ? "bg-vivo" : "bg-tinta") : i < iVista ? "bg-tinta/45" : esVivo ? "bg-vivo/50" : "bg-tinta/18"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
