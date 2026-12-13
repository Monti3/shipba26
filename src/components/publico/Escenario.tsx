"use client";

import { AnimatePresence, motion } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMarcoVivo } from "@/components/useMarcoVivo";
import type { Paleta } from "@/core/dominio/brief";
import type { SlideLigera } from "@/core/dominio/enlace";
import type { FotoVisual } from "@/core/dominio/visual";
import { EscenarioVisual } from "@/components/estudio/EscenarioVisual";
import { codigoCompleto } from "@/core/publico/recepcion";
import { useStore } from "@/core/react";
import { Generado } from "@/design/icons";
import { documentoSlide, htmlBase } from "@/lib/documento";
import type { Slide } from "@/lib/lienzo";
import { Cerrar, Expandir } from "./iconos";
import type { StoreCharla } from "./useCharla";

export const tieneInteractiva = (s: SlideLigera) => s.rica.estado === "lista";
export const armandoInteractiva = (s: SlideLigera) => s.rica.estado === "generando" || s.rica.estado === "probando";

/* ------------------------------------------------------------------ */
/* La lámina: la slide de 1280×720, igual que en el proyector            */
/* ------------------------------------------------------------------ */

/**
 * Una slide a tamaño real (1280×720), con sus dos capas apiladas en el MISMO lugar: la base y,
 * cuando está terminada, la interactiva. Las dos crecen sin recargarse (ver `useMarcoVivo`).
 * Ninguna capa empuja a otra: el que la monta decide el tamaño con un `transform: scale`.
 * Lee su propio código del store: cuando llega solo se redibuja esta lámina.
 */
const Lamina = memo(function Lamina({
  store,
  slide,
  paleta,
  fuente,
  tocable,
}: {
  store: StoreCharla;
  slide: SlideLigera;
  paleta: Paleta;
  /** Cambia cuando la tipografía quedó cargada: rearma los documentos con la fuente adentro. */
  fuente: boolean;
  /** La interactiva recibe toques (pantalla completa). En el escenario chico no: ahí se desliza. */
  tocable: boolean;
}) {
  const { id } = slide;
  // El código completo se carga oculto mientras el estudio todavía lo prueba: al «lista» ya está dibujado.
  const completo = useStore(store, useCallback((s) => codigoCompleto(s, id), [id]));
  // El documento se arma una sola vez: lo que cambia de la base viaja en `cambios`.
  const htmlDeBase = useMemo(() => htmlBase(slide as unknown as Slide, true), [slide]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => documentoSlide(htmlDeBase, paleta, `${id}:base:0`, false, { kitPublico: true }), [id, paleta, fuente]);
  const { marco: marcoBase, alCargar: alCargarBase } = useMarcoVivo(useMemo(() => ({ lgBase: htmlDeBase }), [htmlDeBase]));
  const token = `${id}:publico:${slide.rica.version}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rica = useMemo(() => (completo ? documentoSlide(completo, paleta, token, false, { kitPublico: true }) : null), [completo, paleta, token, fuente]);

  // La interactiva carga oculta y aparece cuando avisa «listo»: nunca un cuadro en blanco.
  const [visto, setVisto] = useState<string | null>(null);
  useEffect(() => {
    if (!rica) return;
    const alMensaje = (e: MessageEvent) => {
      const d = e.data as { lg?: boolean; token?: string; tipo?: string };
      if (d?.lg && d.token === token && d.tipo === "listo") setVisto(token);
    };
    window.addEventListener("message", alMensaje);
    // Si el aviso se pierde, se muestra igual: el estudio ya la probó.
    const t = setTimeout(() => setVisto(token), 2500);
    return () => {
      window.removeEventListener("message", alMensaje);
      clearTimeout(t);
    };
  }, [rica, token]);
  const ricaVisible = Boolean(rica) && visto === token && tieneInteractiva(slide);
  const { puntos, sumas } = slide;
  const { marco: marcoRica, alCargar: alCargarRica } = useMarcoVivo(
    useMemo(() => (ricaVisible && sumas ? { lgSuma: puntos.slice(sumas.desde), lgPiezas: sumas.piezas } : null), [ricaVisible, puntos, sumas]),
  );

  return (
    <div className="absolute top-0 left-0 h-[720px] w-[1280px]" style={{ background: paleta.fondo }}>
      <iframe
        ref={marcoBase}
        onLoad={alCargarBase}
        title={slide.titulo}
        srcDoc={base}
        sandbox="allow-scripts"
        className="pointer-events-none absolute top-0 left-0 h-[720px] w-[1280px] border-0"
      />
      {rica && (
        <iframe
          key={token}
          ref={marcoRica}
          onLoad={alCargarRica}
          title={`${slide.titulo} (interactiva)`}
          srcDoc={rica}
          sandbox="allow-scripts"
          className={`absolute top-0 left-0 h-[720px] w-[1280px] border-0 transition-opacity duration-[900ms] ${tocable ? "" : "pointer-events-none"}`}
          style={{ opacity: ricaVisible ? 1 : 0 }}
        />
      )}
    </div>
  );
});

/** Mide el ancho de una caja para escalar la lámina de 1280 px. */
function useEscala<T extends HTMLElement>() {
  const caja = useRef<T>(null);
  const [esc, setEsc] = useState(0);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setEsc(el.clientWidth / 1280);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [caja, esc] as const;
}

/* ------------------------------------------------------------------ */
/* Escenario fijo                                                      */
/* ------------------------------------------------------------------ */

/**
 * El escenario de la slide: 16:9 clavado al ancho de la pantalla. Su alto NO depende de lo que
 * muestre: base, dibujo progresivo e interactiva ocupan la misma caja, así que nada salta cuando
 * llega cada una. Deslizar = anterior / siguiente; un toque = verla en grande (ahí es interactiva).
 */
export function Escena({
  store,
  slide,
  paleta,
  fuente,
  direccion,
  alDeslizar,
  alTocar,
  mundo = null,
  children,
}: {
  store: StoreCharla;
  slide: SlideLigera | null;
  paleta: Paleta | null;
  fuente: boolean;
  direccion: number;
  alDeslizar: (d: 1 | -1) => void;
  alTocar: () => void;
  /**
   * Mundo de la escena viva (/vivo?escena=1), si el público sigue el vivo y el speaker lo está
   * dibujando: reemplaza a la slide en el mismo escenario fijo (3D, o 2D si no hay GPU).
   */
  mundo?: FotoVisual | null;
  /** Avisos y controles flotantes sobre la slide. */
  children?: ReactNode;
}) {
  const [caja, esc] = useEscala<HTMLDivElement>();
  const toque = useRef<{ x: number; y: number; t: number } | null>(null);
  return (
    <div
      ref={caja}
      data-escenario
      className="relative aspect-video w-full shrink-0 touch-pan-y overflow-hidden rounded-[18px] border border-linea bg-noche-2 select-none"
      style={paleta ? { background: paleta.fondo } : undefined}
      onPointerDown={(e) => (toque.current = { x: e.clientX, y: e.clientY, t: e.timeStamp })}
      onPointerCancel={() => (toque.current = null)}
      onPointerUp={(e) => {
        const t = toque.current;
        toque.current = null;
        if (!t || (e.target as HTMLElement).closest("button")) return;
        const dx = e.clientX - t.x;
        const dy = e.clientY - t.y;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3) alDeslizar(dx < 0 ? 1 : -1);
        else if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && e.timeStamp - t.t < 500 && slide) alTocar();
      }}
    >
      {mundo ? (
        <div className="absolute inset-0" data-mundo={mundo.plano ?? ""}>
          <EscenarioVisual foto={mundo} />
        </div>
      ) : null}
      <AnimatePresence initial={false} custom={direccion}>
        {mundo ? null : slide && paleta && esc > 0 ? (
          <motion.div
            key={slide.id}
            custom={direccion}
            variants={{
              entra: (d: number) => ({ opacity: 0, x: d * 48 }),
              quieta: { opacity: 1, x: 0 },
              sale: (d: number) => ({ opacity: 0, x: d * -48 }),
            }}
            initial="entra"
            animate="quieta"
            exit="sale"
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            <div className="absolute top-0 left-0 h-[720px] w-[1280px] origin-top-left" style={{ transform: `scale(${esc})` }}>
              <Lamina store={store} slide={slide} paleta={paleta} fuente={fuente} tocable={false} />
            </div>
          </motion.div>
        ) : (
          !slide && (
            <motion.div key="vacio" exit={{ opacity: 0 }} className="absolute inset-0 grid place-items-center bg-noche-2">
              <div className="flex flex-col items-center gap-3 text-center">
                <Generado size={30} className="generando text-tinta-2" />
                <p className="dato text-tinta-3">Escuchando la primera idea</p>
              </div>
            </motion.div>
          )
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ficha: la idea en texto legible                                     */
/* ------------------------------------------------------------------ */

/**
 * La slide en el escenario es la del proyector, chica. Abajo va lo mismo en texto de celular:
 * tema, título, idea, puntos y dato. Ocupa el alto que sobra y, si no entra, se desplaza adentro.
 */
export function Ficha({ slide }: { slide: SlideLigera | null }) {
  if (!slide) {
    return (
      <div className="min-h-0 flex-1 px-1 pt-5">
        <p className="text-[24px] leading-[1.1] font-extralight tracking-[-0.035em] text-balance">La slide aparece acá apenas el speaker explique la primera idea.</p>
        <p className="mt-3 text-[15px] leading-snug text-tinta-2">No hace falta tocar nada: se arma sola mientras habla.</p>
      </div>
    );
  }
  const largo = slide.titulo.length > 46;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-4 pb-3 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] [scrollbar-width:none]">
      <motion.div key={slide.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
        <div className="flex items-center justify-between gap-3">
          <p className="dato min-w-0 truncate text-tinta-3">
            {slide.tema} · {slide.tipo}
          </p>
          {(armandoInteractiva(slide) || tieneInteractiva(slide)) && (
            <p className="dato flex shrink-0 items-center gap-1.5 text-tinta-2" aria-live="polite">
              <Generado size={14} className={armandoInteractiva(slide) ? "generando" : ""} />
              {armandoInteractiva(slide) ? "Dibujando" : "Interactiva"}
            </p>
          )}
        </div>
        <h2 className={`mt-2 font-light tracking-[-0.035em] text-balance ${largo ? "text-[21px] leading-[1.12]" : "text-[24px] leading-[1.1]"}`}>{slide.titulo}</h2>
        {slide.idea && <p className="mt-2 text-[15px] leading-[1.4] text-tinta-2">{slide.idea}</p>}
        {slide.puntos.length > 0 && (
          <ul className="mt-3.5 grid gap-2">
            {slide.puntos.map((p, i) => (
              <li key={`${i}-${p}`} className="relative pl-5 text-[15px] leading-[1.35]">
                <span className="absolute top-[0.66em] left-0 h-px w-3 bg-tinta-2" />
                {p}
              </li>
            ))}
          </ul>
        )}
        {slide.dato && (
          <div className="mt-4 border-l border-linea-2 pl-4">
            <p className="text-[40px] leading-none font-medium tracking-[-0.03em]">{slide.dato.valor}</p>
            <p className="mt-1.5 text-[14px] leading-snug text-tinta-2">{slide.dato.etiqueta}</p>
          </div>
        )}
      </motion.div>
    </div>
  );
}

/** Una línea chica de contexto bajo la slide: tema · tipo, y si hay versión interactiva. */
export function Contexto({ slide, accion }: { slide: SlideLigera | null; accion?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-3 pl-1">
      <p className="dato min-w-0 truncate text-tinta-3">{slide ? `${slide.tema} · ${slide.tipo}` : "Escuchando"}</p>
      {accion}
      {!accion && slide && (armandoInteractiva(slide) || tieneInteractiva(slide)) && (
        <p className="dato flex shrink-0 items-center gap-1.5 pr-1 text-tinta-2" aria-live="polite">
          <Generado size={14} className={armandoInteractiva(slide) ? "generando" : ""} />
          {armandoInteractiva(slide) ? "Dibujando" : "Interactiva"}
        </p>
      )}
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
 * La slide en 16:9 ocupando toda la pantalla, tocable. Si el celular está parado, se gira 90°:
 * el público lo acuesta sin depender del bloqueo de rotación.
 */
export function Inmersivo({
  store,
  slide,
  paleta,
  fuente,
  conSubtitulos,
  arriba,
  alCerrar,
}: {
  store: StoreCharla;
  slide: SlideLigera;
  paleta: Paleta;
  fuente: boolean;
  conSubtitulos: boolean;
  arriba?: ReactNode;
  alCerrar?: () => void;
}) {
  const { w, h } = useTamano();
  const girar = h > w;
  const ancho = girar ? h : w;
  const alto = girar ? w : h;
  if (!w) return null;
  const esc = Math.min(ancho / 1280, alto / 720);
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
      <div className="absolute top-1/2 left-1/2" style={{ width: ancho, height: alto, transform: `translate(-50%, -50%) rotate(${girar ? 90 : 0}deg)` }}>
        <div className="absolute top-1/2 left-1/2 h-[720px] w-[1280px]" style={{ transform: `translate(-50%, -50%) scale(${esc})` }}>
          <Lamina store={store} slide={slide} paleta={paleta} fuente={fuente} tocable />
        </div>

        <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2">
          <div className="pointer-events-auto">{arriba}</div>
          {alCerrar && (
            <button type="button" onClick={alCerrar} aria-label="Cerrar" className="glass-oscuro pointer-events-auto grid size-11 place-items-center rounded-full text-tinta">
              <Cerrar size={20} />
            </button>
          )}
        </div>

        {conSubtitulos && (
          <div className="glass-oscuro pointer-events-none absolute right-4 bottom-4 w-[min(46%,520px)] rounded-2xl px-4 py-2.5">
            <Subtitulos store={store} className="text-[15px]" />
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Subtítulos                                                          */
/* ------------------------------------------------------------------ */

const selSub = (s: { sub: { parcial: string; final: string } }) => s.sub;

/**
 * Dos líneas como mucho, alto fijo, pegadas abajo: lo último que dijo en gris, lo que está diciendo
 * en blanco. Se suscribe solo a los subtítulos: llegan varias veces por segundo y no redibujan el resto.
 */
export function Subtitulos({ store, className = "", alto = "h-[2.8em]", vacio }: { store: StoreCharla; className?: string; alto?: string; vacio?: string }) {
  const sub = useStore(store, selSub);
  return (
    <div className={`flex ${alto} flex-col justify-end overflow-hidden leading-[1.4] ${className}`} aria-live="off" data-subtitulos>
      {vacio && !sub.final && !sub.parcial ? (
        <p className="text-tinta-3">{vacio}</p>
      ) : (
        <p>
          <span className="text-tinta-2">{sub.final} </span>
          <span className="text-tinta">{sub.parcial}</span>
        </p>
      )}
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
    <div className="flex h-6 items-center gap-1" role="tablist" aria-label="Slides de la charla">
      {orden.map((id, i) => {
        const esVivo = enVivo && id === actual;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === vista}
            aria-label={`Slide ${i + 1}${esVivo ? ", en vivo" : ""}`}
            onClick={() => alElegir(id)}
            className="flex h-full min-w-0 flex-1 items-center"
          >
            <span
              className={`block h-[2px] w-full rounded-full transition-colors duration-300 ${
                id === vista ? "bg-tinta" : i < iVista ? "bg-tinta/40" : "bg-tinta/15"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export { Expandir };
