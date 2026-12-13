"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { VistaPrevia } from "@/components/VistaPrevia";
import { Gesto } from "@/design/icons";
import type { Brief } from "@/lib/brief";
import { documentoSlide, htmlBase, precargarFuente } from "@/lib/documento";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { cuadro, GUION, T_INICIO, type IdeaEnTiempo } from "./guion";

/**
 * El escenario: la pantalla del proyector, con el producto andando.
 *
 * No es un video ni un dibujo: cada slide es el código de ejemplo del kit, que «llega»
 * de a tandas y se ejecuta con las mismas piezas que el estudio (documento aislado en un
 * iframe con sandbox, dibujo progresivo de `VistaPrevia`, slide base mientras tanto).
 * Lo único guionado es la voz y el ritmo al que llega el código, y la página lo dice.
 *
 * Este archivo trae el reloj (`useEscenario`) y la pantalla (`Pantalla`); la primera
 * pantalla del inicio (`Hero`) los compone con el subtítulo y la línea de voz.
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

/**
 * Los tonos fijos del kit (pedestales, luces de contra y relleno) también pasan a gris:
 * el kit los lee de estas variables opcionales; en una charla no existen y no cambia nada.
 */
const TONOS = `<style>:root{--kit-hondo:#2B2B2B;--kit-cian:#DADADA;--kit-menta:#8C8C8C;--kit-lima:#FFFFFF;--kit-texto2:#A0A0A0;--kit-texto3:#767676;--lg-t2:#A0A0A0;--lg-t3:#767676;--cian:#DADADA;--hondo:#2B2B2B;--lg-cian:#DADADA;--lg-hondo:#2B2B2B;--lg-menta:#8C8C8C;--lg-lima:#FFFFFF}</style>`;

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

/**
 * Reloj y estado de la demostración. El inicio lo comparte entre la pantalla, el
 * subtítulo y la línea de voz: todo sale del mismo segundo del guion.
 */
export function useEscenario() {
  const reducido = useMedia("(prefers-reduced-motion: reduce)");
  const movil = useMedia("(max-width: 767px)");
  const tactil = useMedia("(pointer: coarse)");

  const marco = useRef<HTMLDivElement>(null);
  const reloj = useRef(T_INICIO);
  const [t, setT] = useState(T_INICIO);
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
  /** Primer acto: todavía no se entendió ninguna idea, el marco está vacío y se va plegando. */
  const vacio = !reducido && c.vuelta < 0;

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

  const prefijo = TONOS + (movil ? CSS_MOVIL : "");
  // Mismo largo que el original: el ritmo al que «llega» el código no cambia.
  const html = useMemo(() => idea.html.replaceAll("#D4FF3A", "#FFFFFF").replaceAll("#2A2F3A", "#2B2B2B"), [idea]);
  const docBase = useMemo(
    () => (fuentes ? documentoSlide(prefijo + htmlBase(slideBase(idea)), PALETA, `${token}:base`) : ""),
    [fuentes, prefijo, idea, token],
  );
  const docFinal = useMemo(
    () => (fuentes && c.completa ? documentoSlide(prefijo + SIN_RUEDA + html, PALETA, token) : ""),
    [fuentes, c.completa, prefijo, html, token],
  );
  const parcial = c.completa ? prefijo + html : c.llegaron > 0 ? prefijo + html.slice(0, c.llegaron) : null;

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

  const valor = {
    c,
    idea,
    dicha,
    token,
    reducido,
    movil,
    tactil,
    aLaVista,
    fuentes,
    escala,
    vacio,
    finalLista,
    enMano,
    sobre,
    generando,
    estado,
    docBase,
    docFinal,
    parcial,
    setSobre,
    setMano,
  };
  return { e: valor, marco, reloj };
}

export type EstadoEscenario = ReturnType<typeof useEscenario>["e"];

/**
 * La pantalla. No trae borde propio: en el inicio el marco lo dibuja la línea de voz
 * (`LineaDeVoz`), que baja por los costados y cierra abajo.
 */
export function Pantalla({ e, marco, className = "" }: { e: EstadoEscenario; marco: RefObject<HTMLDivElement | null>; className?: string }) {
  const { c, idea, token, tactil, escala, fuentes, vacio, finalLista, enMano, sobre } = e;
  return (
    <div
      ref={marco}
      onPointerEnter={(ev) => ev.pointerType === "mouse" && e.setSobre(true)}
      onPointerLeave={() => e.setSobre(false)}
      className={`relative aspect-[24/25] overflow-hidden rounded-b-[16px] bg-noche [clip-path:inset(0_round_0_0_16px_16px)] md:aspect-video ${className}`}
    >
      {escala > 0 && fuentes && !vacio && (
        <div className="absolute top-0 left-0" style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${escala})`, transformOrigin: "top left" }}>
          {!finalLista && !c.escuchando && <Capa key={`${token}:base`} doc={e.docBase} visible interactiva={false} titulo={`${idea.titulo} (slide base)`} />}
          {!c.escuchando && (
            <VistaPrevia
              key={`${token}:previa`}
              id={token}
              version={1}
              estado={finalLista ? "lista" : c.completa ? "probando" : "generando"}
              parcial={e.parcial}
              paleta={PALETA}
              titulo={idea.titulo}
            />
          )}
          {c.completa && <Capa key={`${token}:rica`} doc={e.docFinal} visible={finalLista} interactiva={finalLista && (!tactil || enMano)} titulo={`${idea.titulo}: slide interactiva`} />}
        </div>
      )}

      {/* Invitación a tocarla. En táctil es un botón: hasta entonces el dedo sigue haciendo scroll. */}
      {finalLista && tactil && !enMano && (
        <button type="button" onClick={() => e.setMano(token)} className="absolute inset-0 flex items-end justify-end p-3.5" aria-label="Tocar la slide">
          <span className="glass-oscuro flex h-9 items-center gap-1.5 rounded-full pr-3.5 pl-2.5 text-[13px] font-normal text-tinta">
            <Gesto size={17} />
            Tocar la slide
          </span>
        </button>
      )}
      {enMano && (
        <button
          type="button"
          onClick={() => e.setMano(null)}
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
  );
}
