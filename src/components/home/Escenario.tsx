"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { VistaPrevia } from "@/components/VistaPrevia";
import { Generado, Gesto } from "@/design/icons";
import type { Brief } from "@/lib/brief";
import { documentoSlide, htmlBase, precargarFuente } from "@/lib/documento";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { cuadro, GUION, type IdeaEnTiempo } from "./guion";

/**
 * El escenario: la pantalla del proyector, con el producto andando.
 *
 * No es un video ni un dibujo: cada slide es el código de ejemplo del kit, que «llega»
 * de a tandas y se ejecuta con las mismas piezas que el estudio (documento aislado en un
 * iframe con sandbox, dibujo progresivo de `VistaPrevia`, slide base mientras tanto).
 * Lo único guionado es la voz y el ritmo al que llega el código, y la página lo dice.
 *
 * Se pausa fuera de pantalla o con la pestaña oculta; con movimiento reducido queda un
 * cuadro fijo. En pantallas táctiles la slide no captura el dedo hasta que se la pide,
 * para no trabar el scroll.
 */

/**
 * En el inicio las slides van en blanco y gris, como el resto de la página: es la misma
 * slide del kit con otra paleta en el brief (en una charla, la paleta la elige el speaker).
 */
const PALETA: Brief["paleta"] = { fondo: "#000000", texto: "#F4F4F4", acento: "#FFFFFF", acento2: "#A0A0A0" };

/** Ancho de diseño del documento de una slide (el iframe siempre mide 1280 × 720). */
const DOC_W = 1280;
/** En celular la slide se reacomoda en vertical dentro del mismo documento. */
const MOVIL_W = 576;
const MOVIL_H = 600;
const ESCALA_NODO = SLIDE_W / DOC_W;

/** Reacomodo casi cuadrado (576 × 600): título arriba, escena al medio, controles abajo. */
const CSS_MOVIL = `<style>
html,body,#slide{width:${MOVIL_W}px!important;height:${MOVIL_H}px!important}
.lg-titulo{left:32px!important;top:30px!important;max-width:512px!important}
.lg-titulo .lg-k{margin-bottom:14px!important}
.lg-titulo h1{font-size:40px!important}
.lg-titulo p{font-size:20px!important;margin-top:12px!important}
.lg-titulo .lg-cifra{font-size:44px!important;margin-top:10px!important}
.lg-titulo .lg-cifra-e{margin-top:4px!important;font-size:11px!important}
.lg-escena{top:190px!important;left:0!important;right:0!important;bottom:92px!important;width:auto!important;transform:scale(1.15);transform-origin:50% 70%}
.lg-controles{left:32px!important;right:32px!important;bottom:28px!important;max-width:none!important}
.lg-pista{display:none!important}
.lg-etiqueta{font-size:15px!important;padding:5px 10px 5px 8px!important;gap:6px!important}
.lg-etiqueta small{font-size:10px!important}
.lg-etiqueta:has(small){transition:opacity .3s!important}
.lg-etiqueta:has(small):not(.on){opacity:0!important}
.lgb{padding:0 36px!important}
.lgb-t{font-size:54px!important;max-width:100%!important}
.lgb-x{font-size:22px!important}
.lgb-l{left:36px!important;right:36px!important;bottom:44px!important;max-width:240px!important}
.lgb-a{right:36px!important;bottom:22px!important}
</style>`;

/**
 * La rueda del mouse no le llega a la escena 3D (que haría zoom y frenaría la página):
 * así el scroll sigue de largo aunque el cursor esté sobre la slide.
 */
const SIN_RUEDA = `<script>addEventListener("wheel",function(e){e.stopImmediatePropagation()},true)</script>`;

const slideBase = (i: IdeaEnTiempo) => ({ tema: i.tema, tipo: i.tipo, titulo: i.titulo, idea: i.bajada }) as Slide;

function useMedia(consulta: string) {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}

const segundos = (s: number) => `${s.toFixed(1).replace(".", ",")} s`;

/** Cuadro fijo para movimiento reducido: la proporción (no gira sola), ya lista. */
const T_FIJO = GUION[1].t0 + GUION[1].dur - 1;
/** Con la slide «en la mano» (táctil), se suelta sola pasado este tiempo. */
const MANO_MS = 25_000;

function Capa({ doc, visible, interactiva, titulo }: { doc: string; visible: boolean; interactiva: boolean; titulo: string }) {
  return (
    <iframe
      title={titulo}
      srcDoc={doc}
      sandbox="allow-scripts"
      tabIndex={interactiva ? 0 : -1}
      className="absolute top-0 left-0 border-0"
      style={{
        width: DOC_W,
        height: 720,
        transform: `scale(${ESCALA_NODO})`,
        transformOrigin: "top left",
        opacity: visible ? 1 : 0,
        transition: "opacity 600ms ease",
        pointerEvents: interactiva ? "auto" : "none",
      }}
    />
  );
}

export function Escenario({ className = "" }: { className?: string }) {
  const reducido = useMedia("(prefers-reduced-motion: reduce)");
  const movil = useMedia("(max-width: 767px)");
  const tactil = useMedia("(pointer: coarse)");

  const marco = useRef<HTMLDivElement>(null);
  const reloj = useRef(0);
  const [t, setT] = useState(0);
  const [ancho, setAncho] = useState(0);
  const [fuentes, setFuentes] = useState(false);
  const [aLaVista, setALaVista] = useState(false);
  const [sobre, setSobre] = useState(false);
  /** Slide que ya avisó «listo» y cuánto tardó desde que se entendió la idea. */
  const [lista, setLista] = useState<{ token: string; s: number } | null>(null);
  /** Slide que el visitante tomó con el dedo (táctil). */
  const [mano, setMano] = useState<string | null>(null);

  const c = cuadro(reducido ? T_FIJO : t);
  const idea = GUION[c.escena];
  const dicha = GUION[c.hablando];
  const token = `inicio:${c.escena}:${c.vuelta}:${movil ? "m" : "pc"}`;
  const finalLista = lista?.token === token;
  const enMano = mano === token && finalLista;
  const frenado = finalLista && (enMano || (sobre && !tactil));

  useEffect(() => {
    let vivo = true;
    precargarFuente().then(() => vivo && setFuentes(true));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    const el = marco.current;
    if (!el) return;
    const medir = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    medir.observe(el);
    const ver = new IntersectionObserver(
      ([e]) => {
        setALaVista(e.isIntersecting);
        if (!e.isIntersecting) setMano(null);
      },
      { threshold: 0.15 },
    );
    ver.observe(el);
    return () => {
      medir.disconnect();
      ver.disconnect();
    };
  }, []);

  // El reloj de la demostración: solo corre a la vista y con la pestaña visible.
  useEffect(() => {
    if (reducido || !fuentes || !aLaVista || frenado) return;
    let ultimo = performance.now();
    const id = setInterval(() => {
      const ahora = performance.now();
      const dt = Math.min(0.25, (ahora - ultimo) / 1000);
      ultimo = ahora;
      if (document.hidden) return;
      reloj.current += dt;
      setT(reloj.current);
    }, 100);
    return () => clearInterval(id);
  }, [reducido, fuentes, aLaVista, frenado]);

  // La slide final avisa «listo» desde su iframe: recién ahí reemplaza al dibujo progresivo.
  useEffect(() => {
    const alMensaje = (ev: MessageEvent) => {
      const d = ev.data as { lg?: boolean; token?: string; tipo?: string };
      if (!d?.lg || d.tipo !== "listo" || d.token !== token) return;
      setLista((l) => (l?.token === token ? l : { token, s: cuadro(reloj.current).desdeIdea }));
    };
    window.addEventListener("message", alMensaje);
    return () => window.removeEventListener("message", alMensaje);
  }, [token]);

  useEffect(() => {
    if (!enMano) return;
    const id = setTimeout(() => setMano(null), MANO_MS);
    return () => clearTimeout(id);
  }, [enMano]);

  const prefijo = movil ? CSS_MOVIL : "";
  const docBase = useMemo(
    () => (fuentes ? documentoSlide(prefijo + htmlBase(slideBase(idea)), PALETA, `${token}:base`) : ""),
    [fuentes, prefijo, idea, token],
  );
  const docFinal = useMemo(
    () => (fuentes && c.completa ? documentoSlide(prefijo + SIN_RUEDA + idea.html, PALETA, token) : ""),
    [fuentes, c.completa, prefijo, idea, token],
  );
  const parcial = c.completa ? prefijo + idea.html : c.llegaron > 0 ? prefijo + idea.html.slice(0, c.llegaron) : null;

  const escala = ancho > 0 ? ancho / ((movil ? MOVIL_W : DOC_W) * ESCALA_NODO) : 0;
  const generando = !reducido && !c.escuchando && !finalLista;
  const estado = reducido
    ? "Slide generada por IA"
    : frenado
      ? "En pausa mientras la usás"
      : c.escuchando
        ? "Escuchando la idea"
        : finalLista
          ? `Idea → slide · ${segundos(lista?.s ?? 0)}`
          : `Escribiendo la slide · ${segundos(c.desdeIdea)}`;

  return (
    <div className={className}>
      <div
        ref={marco}
        onPointerEnter={(e) => e.pointerType === "mouse" && setSobre(true)}
        onPointerLeave={() => setSobre(false)}
        className="relative aspect-[24/25] w-full overflow-hidden rounded-[14px] border border-linea-2 bg-noche md:aspect-video md:rounded-[18px]"
      >
        {escala > 0 && fuentes && (
          <div className="absolute top-0 left-0" style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${escala})`, transformOrigin: "top left" }}>
            {!finalLista && !c.escuchando && <Capa key={`${token}:base`} doc={docBase} visible interactiva={false} titulo={`${idea.titulo} (slide base)`} />}
            {!c.escuchando && (
              <VistaPrevia
                key={`${token}:previa`}
                id={token}
                version={1}
                estado={finalLista ? "lista" : c.completa ? "probando" : "generando"}
                parcial={parcial}
                paleta={PALETA}
                titulo={idea.titulo}
              />
            )}
            {c.completa && <Capa key={`${token}:rica`} doc={docFinal} visible={finalLista} interactiva={finalLista && (!tactil || enMano)} titulo={`${idea.titulo}: slide interactiva`} />}
          </div>
        )}

        {/* Invitación a tocarla. En táctil es un botón: hasta entonces el dedo sigue haciendo scroll. */}
        {finalLista && tactil && !enMano && (
          <button type="button" onClick={() => setMano(token)} className="absolute inset-0 flex items-end justify-end p-3.5" aria-label="Tocar la slide">
            <span className="glass-oscuro flex h-9 items-center gap-1.5 rounded-full pr-3.5 pl-2.5 text-[13px] font-normal text-tinta">
              <Gesto size={17} />
              Tocar la slide
            </span>
          </button>
        )}
        {enMano && (
          <button
            type="button"
            onClick={() => setMano(null)}
            className="glass-oscuro absolute top-3 right-3 flex h-10 items-center rounded-full px-4 text-[14px] font-normal text-tinta"
          >
            Soltar
          </button>
        )}
        {!tactil && (
          <p
            aria-hidden
            className={`glass-oscuro pointer-events-none absolute top-4 right-4 flex h-9 items-center gap-2 rounded-full pr-4 pl-3 text-[14px] font-normal text-tinta transition-opacity duration-500 ${
              finalLista && !sobre ? "opacity-100" : "opacity-0"
            }`}
          >
            <Gesto size={17} />
            Probala: es la slide real
          </p>
        )}
      </div>

      {/* Lo que se oye, y en qué anda el motor */}
      <div className="mt-3.5 grid grid-cols-[auto_1fr] items-start gap-x-6 gap-y-2 md:mt-4 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <p className="dato flex h-[1.5rem] items-center gap-2 text-tinta md:h-[1.85rem]">
          <span className="punto" data-late />
          Subtítulo
        </p>
        <p className="dato flex h-[1.5rem] items-center justify-end gap-2 text-tinta-2 md:order-3 md:h-[1.85rem] md:w-[290px]" aria-hidden>
          <Generado size={15} className={`shrink-0 text-tinta ${generando ? "generando" : ""}`} />
          {estado}
        </p>
        <div className="col-span-2 md:order-2 md:col-span-1">
          <p className="sr-only">Subtítulo de ejemplo: {dicha.frase}</p>
          <p aria-hidden className="flex h-[2lh] flex-col justify-end overflow-hidden text-[17px] leading-[1.42] font-light text-tinta md:text-[21px] md:leading-[1.4]">
            <span className="block min-h-full shrink-0">
              {dicha.palabras.slice(0, c.palabras).map((p, i) => (
                <span key={`${c.hablando}:${i}`} className={i === c.palabras - 1 && !reducido ? "motion-safe:animate-[palabra_.28s_ease-out]" : undefined}>
                  {p.txt}{" "}
                </span>
              ))}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
