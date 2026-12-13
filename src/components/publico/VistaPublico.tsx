"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import type { SlideLigera } from "@/core/dominio/enlace";
import { inicioLocal, navegacion, senal, type EstadoRecepcion } from "@/core/publico/recepcion";
import { useStore } from "@/core/react";
import { superficial } from "@/core/store";
import { Chevron, Compartir, Flecha, Reel } from "@/design/icons";
import { documentoSlide, PALETA_ACIDO, precargarFuente } from "@/lib/documento";
import { publicoDisponible, type ReelPublico } from "@/lib/publico";
import { AvisoConexion, Diagnostico, IndicadorConexion } from "./Conexion";
import { BarraIdeas, Contexto, Escena, Expandir, Ficha, Inmersivo, Subtitulos, useApaisado } from "./Escenario";
import { Espera, type Conexion } from "./Espera";
import { MePerdi } from "./MePerdi";
import { Reels } from "./Reels";
import { Resumen } from "./Resumen";
import { compartir, useCharla, useCronometro } from "./useCharla";

type Pestana = "vivo" | "reels";

/** Lo que mira la pantalla entera. Subtítulos y código NO están acá: cada uno se suscribe a lo suyo. */
const selVista = (s: EstadoRecepcion) => ({
  senal: senal(s),
  tieneFoto: s.tieneFoto,
  vivo: s.estado.vivo,
  inicio: inicioLocal(s),
  orden: s.orden,
  actual: s.actual,
  slides: s.slides,
  paleta: s.paleta,
  reels: s.reels,
  visual: s.visual,
});

/** Calienta el kit y three.js en un iframe igual al de las slides: la primera interactiva no espera la descarga. */
function PrecargaKit() {
  const [hecho, setHecho] = useState(false);
  const doc = useMemo(
    () => (typeof window === "undefined" ? "" : documentoSlide(`<script type="module">import 'three';import 'lg-kit';document.getElementById('slide').textContent='ok';</script>`, PALETA_ACIDO, "precarga", false, { kitPublico: true })),
    [],
  );
  useEffect(() => {
    const t = setTimeout(() => setHecho(true), 12_000);
    const alMensaje = (e: MessageEvent) => (e.data as { token?: string })?.token === "precarga" && setHecho(true);
    window.addEventListener("message", alMensaje);
    return () => {
      clearTimeout(t);
      window.removeEventListener("message", alMensaje);
    };
  }, []);
  if (hecho || !doc) return null;
  return <iframe title="Precarga" aria-hidden tabIndex={-1} srcDoc={doc} sandbox="allow-scripts" className="pointer-events-none absolute size-px opacity-0" />;
}

/**
 * Recorrido del público (celular, vertical):
 * 1. Entra por QR → si la charla no arrancó, espera (sin errores crudos).
 * 2. En vivo, como una app: cabecera mínima (logo, código, EN VIVO + duración, conexión), el
 *    ESCENARIO FIJO 16:9 con la slide del proyector (base → dibujo progresivo → interactiva, sin
 *    saltos), navegación «‹ 3 / 7 ›» + deslizar, la idea en texto legible, subtítulos y la barra
 *    de acciones (Reels · Me perdí · Compartir).
 *    Si mirás una slide anterior y llega una nueva, no te arrastra: te avisa y «Volver al vivo» queda a mano.
 * 3. Reels: feed vertical a pantalla completa. Si sale uno mientras mirás el vivo, aviso arriba.
 * 4. Terminó: resumen con las ideas, los reels y el link para compartir.
 */
export function VistaPublico() {
  const params = useParams<{ codigo: string }>();
  const codigo = (params?.codigo ?? "").toUpperCase();

  const [pestana, setPestana] = useState<Pestana>("vivo");
  // Lo que el público eligió mirar vale para la fase en la que lo eligió (en vivo / terminada):
  // al terminar la charla se vuelve solo al resumen.
  const [eleccion, setEleccion] = useState<{ id: string | null; grande: boolean; fase: "vivo" | "fin" } | null>(null);
  const [focoReel, setFocoReel] = useState<string | null>(null);
  const [aviso, setAviso] = useState<ReelPublico | null>(null);
  const [sinVer, setSinVer] = useState(false);
  const [nota, setNota] = useState<string | null>(null);
  const [fuente, setFuente] = useState(false);
  const [mePerdi, setMePerdi] = useState(false);
  const [diagnostico, setDiagnostico] = useState(false);
  const pestanaRef = useRef(pestana);
  useEffect(() => {
    pestanaRef.current = pestana;
  }, [pestana]);

  const alReelNuevo = useCallback((r: ReelPublico) => {
    if (pestanaRef.current === "reels") return;
    setAviso(r);
    setSinVer(true);
  }, []);
  const store = useCharla(codigo, alReelNuevo);
  const v = useStore(store, selVista, superficial);
  const reintentar = useCallback(() => store.despachar({ tipo: "reintentar" }), [store]);
  const reloj = useCronometro(v.vivo ? v.inicio : null);
  const apaisado = useApaisado();

  useEffect(() => {
    precargarFuente().then(() => setFuente(true));
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 7000);
    return () => clearTimeout(t);
  }, [aviso]);

  useEffect(() => {
    if (!nota) return;
    const t = setTimeout(() => setNota(null), 2200);
    return () => clearTimeout(t);
  }, [nota]);

  // Link compartido de un reel (?reel=<id>): entra directo al reel.
  const reelPedido = useRef<string | null>(null);
  useEffect(() => {
    reelPedido.current = new URLSearchParams(window.location.search).get("reel");
  }, []);
  useEffect(() => {
    const id = reelPedido.current;
    if (id && v.reels.some((r) => r.id === id)) {
      reelPedido.current = null;
      setPestana("reels");
      setFocoReel(id);
    }
  }, [v.reels]);

  // El estudio corta cada reel con el título de su slide: de ahí sale la idea en una frase.
  const momentos = useMemo(() => {
    const slides = Object.values(v.slides);
    return v.reels.map((r) => ({ ...r, idea: slides.find((s) => s.titulo === r.titulo)?.idea }));
  }, [v.reels, v.slides]);
  const cerrarMePerdi = useCallback(() => setMePerdi(false), []);

  const hayContenido = v.orden.length > 0 || v.reels.length > 0;
  const terminada = v.tieneFoto && !v.vivo && hayContenido;
  const enVivo = v.tieneFoto && v.vivo;

  const fase = terminada ? "fin" : "vivo";
  const vigente = eleccion?.fase === fase ? eleccion : null;
  const elegida = vigente?.id ?? null;
  const grande = vigente?.grande ?? false;
  const setElegida = (id: string | null) => setEleccion({ id, grande, fase });
  const setGrande = (g: boolean) => setEleccion({ id: elegida, grande: g, fase });

  const nav = navegacion(v, elegida);
  // Terminada y sin elegir nada: se ve el resumen, no una slide.
  const idVista = terminada && !elegida ? null : nav.id;
  const slide: SlideLigera | null = idVista ? (v.slides[idVista] ?? null) : null;
  const siguiendo = enVivo && nav.siguiendo;
  const orden = v.orden;

  // Su código se pide primero.
  useEffect(() => {
    store.despachar({ tipo: "mirar", id: idVista });
  }, [store, idVista]);

  // Dirección de la transición (adelante / atrás).
  const [mov, setMov] = useState({ i: nav.indice, dir: 1 });
  if (mov.i !== nav.indice) setMov({ i: nav.indice, dir: nav.indice >= mov.i ? 1 : -1 });
  const direccion = mov.i !== nav.indice ? (nav.indice >= mov.i ? 1 : -1) : mov.dir;

  // Llegó una slide nueva mientras miraba otra: se avisa, no se lo arrastra.
  const [vivoVisto, setVivoVisto] = useState(nav.vivo);
  const [novedad, setNovedad] = useState<string | null>(null);
  if (vivoVisto !== nav.vivo) {
    setVivoVisto(nav.vivo);
    setNovedad(enVivo && !nav.siguiendo ? nav.vivo : null);
  }
  if (novedad && siguiendo) setNovedad(null);
  useEffect(() => {
    if (!novedad) return;
    const t = setTimeout(() => setNovedad(null), 6000);
    return () => clearTimeout(t);
  }, [novedad]);

  const ir = (id: string | null) => id && setElegida(enVivo && id === nav.vivo ? null : id);
  const volverAlVivo = () => setElegida(null);

  const url = typeof window !== "undefined" ? `${window.location.origin}/s/${codigo}` : "";
  const compartirCharla = async () => {
    const r = await compartir({ titulo: "LiveGuide · charla en vivo", texto: enVivo ? "Estoy siguiendo esta charla en vivo:" : "Mirá esta charla:", url });
    if (r === "copiado") setNota("Link copiado");
  };
  const compartirReel = async (reel: ReelPublico) => {
    const r = await compartir({ titulo: reel.titulo, texto: `«${reel.titulo}», un reel de la charla`, url: `${url}?reel=${encodeURIComponent(reel.id)}` });
    if (r === "copiado") setNota("Link copiado");
  };
  const verReels = (id: string | null = null) => {
    setPestana("reels");
    setFocoReel(id);
    setSinVer(false);
    setAviso(null);
  };

  if (!publicoDisponible) return <Espera codigo={codigo} conexion="sin-servicio" alReintentar={reintentar} />;
  if (!hayContenido && !enVivo) {
    const c: Conexion = ({ conectando: "conectando", conectado: "esperando", "sin-estudio": "esperando", reconectando: "reconectando", "sin-conexion": "error", desactualizado: "desactualizado" } as const)[v.senal];
    return <Espera codigo={codigo} conexion={c} alReintentar={reintentar} />;
  }

  const pillVivo = enVivo ? (
    <span className="dato flex items-center gap-2 whitespace-nowrap text-tinta" data-vivo>
      <span className="relative grid size-2 place-items-center">
        <span className="absolute size-2 animate-ping rounded-full bg-vivo/70" />
        <span className="relative size-2 rounded-full bg-vivo" />
      </span>
      En vivo{reloj ? ` · ${reloj}` : ""}
    </span>
  ) : (
    <span className="dato whitespace-nowrap text-tinta-3">{terminada ? "Terminó" : "Por empezar"}</span>
  );

  // Escena viva (/vivo?escena=1): mientras se sigue el vivo, el escenario muestra el mundo 3D/SVG
  // del speaker en lugar de la slide (navegar a una anterior vuelve a las slides).
  const mundo = siguiendo && v.visual?.plano ? v.visual : null;
  // Celular acostado: la slide sola, a pantalla completa.
  const inmersivoAuto = !mundo && apaisado && pestana === "vivo" && slide && v.paleta;
  const ultimas = [...orden].reverse().slice(0, 3).map((id) => v.slides[id]).filter(Boolean);

  return (
    <div className="relative mx-auto h-dvh max-w-[560px] overflow-hidden bg-noche">
      <PrecargaKit />

      {/* -------- Contenido -------- */}
      {pestana === "reels" ? (
        <div className="absolute inset-0">
          <Reels reels={v.reels} foco={focoReel} enVivo={!terminada} alCompartir={compartirReel} />
        </div>
      ) : terminada && !slide ? (
        <div className="absolute inset-0">
          <Resumen ideas={orden.map((id) => v.slides[id]).filter(Boolean)} reels={v.reels} alAbrirIdea={(id) => setElegida(id)} alVerReel={verReels} alCompartir={compartirCharla} />
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col px-3 pt-[calc(max(env(safe-area-inset-top),6px)+52px)] pb-[calc(env(safe-area-inset-bottom)+12px)]">
          {/* Escenario fijo: 16:9 al ancho. Nada de lo que pase adentro cambia su tamaño. */}
          <Escena store={store} slide={slide} paleta={v.paleta} fuente={fuente} direccion={direccion} mundo={mundo} alDeslizar={(d) => ir(d === 1 ? nav.siguiente : nav.anterior)} alTocar={() => setGrande(true)}>
            <AvisoConexion store={store} enVivo={enVivo} alReintentar={reintentar} />
            <AnimatePresence>
              {novedad && v.slides[novedad] && (
                <motion.button
                  key="novedad"
                  type="button"
                  onClick={volverAlVivo}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  role="status"
                  className="glass-oscuro absolute inset-x-2 top-2 z-10 flex h-10 items-center gap-2.5 rounded-full pr-1.5 pl-4 text-left text-[13px] text-tinta"
                >
                  <span className="punto shrink-0" data-late="" />
                  <span className="min-w-0 flex-1 truncate">Slide nueva: {v.slides[novedad].titulo}</span>
                  <span className="shrink-0 rounded-full bg-tinta px-3 py-1.5 text-[12px] font-medium text-noche">Ver</span>
                </motion.button>
              )}
            </AnimatePresence>
          </Escena>

          {/* Navegación: anterior · barra · «3 / 7» · siguiente */}
          <nav aria-label="Slides" className="mt-1.5 flex h-11 shrink-0 items-center gap-2">
            <button type="button" onClick={() => ir(nav.anterior)} disabled={!nav.anterior} aria-label="Slide anterior" className="boton boton-icono shrink-0">
              <Chevron size={20} className="rotate-180" />
            </button>
            <div className="min-w-0 flex-1">
              <BarraIdeas orden={orden} vista={idVista} actual={nav.vivo} enVivo={enVivo} alElegir={ir} />
            </div>
            <span className="w-[58px] shrink-0 text-center font-mono text-[13px] tracking-[0.04em] text-tinta tabular-nums" aria-label={`Slide ${Math.max(1, nav.indice + 1)} de ${Math.max(1, nav.total)}`} data-contador>
              {nav.total ? `${nav.indice + 1} / ${nav.total}` : "– / –"}
            </span>
            <button type="button" onClick={() => ir(nav.siguiente)} disabled={!nav.siguiente} aria-label="Slide siguiente" className="boton boton-icono shrink-0">
              <Chevron size={20} />
            </button>
            <button type="button" onClick={() => setGrande(true)} disabled={!slide} aria-label="Ver la slide en grande" className="boton boton-icono shrink-0">
              <Expandir size={18} />
            </button>
          </nav>

          {enVivo ? (
            <>
              {/* En vivo lo que importa abajo es lo que está diciendo: la slide ya tiene el título y los puntos. */}
              <div className="mt-1">
                <Contexto
                  slide={slide}
                  accion={
                    siguiendo ? undefined : (
                      <button type="button" onClick={volverAlVivo} className="boton-primario boton-ch shrink-0 gap-2 px-3.5 text-[14px] font-medium">
                        <span className="size-2 rounded-full bg-vivo" />
                        Volver al vivo
                        {nav.nuevas > 0 && <span className="dato text-noche/60">+{nav.nuevas}</span>}
                      </button>
                    )
                  }
                />
              </div>
              <div className="relative flex min-h-0 flex-1 flex-col px-1 pb-1">
                <Subtitulos store={store} alto="min-h-0 flex-1" vacio="Acá vas a leer lo que dice, mientras lo dice." className="text-[20px] leading-[1.35] font-light tracking-[-0.01em]" />
                {/* Aviso «salió un reel»: arriba de la zona de subtítulos (se leen pegados abajo), fuera de la slide. */}
      {/* -------- Aviso: salió un reel -------- */}
      <AnimatePresence>
        {aviso && pestana === "vivo" && !mePerdi && (
          <motion.button
            type="button"
            onClick={() => verReels(aviso.id)}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="plano absolute inset-x-0 top-1 z-30 flex items-center gap-3 rounded-[22px] p-2.5 pr-3 text-left shadow-[0_16px_40px_-12px_rgb(0_0_0/0.9)]"
          >
            <span className="relative aspect-[9/16] w-9 shrink-0 overflow-hidden rounded-lg bg-noche-3">
              <video src={`${aviso.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="dato flex items-center gap-1.5 text-tinta-2">
                <Reel size={13} /> Salió un reel
              </span>
              <span className="mt-0.5 block truncate text-[15px]">{aviso.titulo}</span>
            </span>
            <span className="shrink-0 rounded-full bg-tinta px-3.5 py-2 text-[13px] leading-none font-medium text-noche">Ver</span>
          </motion.button>
        )}
      </AnimatePresence>

              </div>
            </>
          ) : (
            <Ficha slide={slide} />
          )}

          {/* Acciones */}
          <div className="mt-3 flex shrink-0 items-center gap-2">
            {terminada ? (
              <button type="button" onClick={() => setElegida(null)} className="boton-primario h-12 min-w-0 flex-[1.3] px-4">
                <Flecha size={18} className="rotate-180" /> Resumen
              </button>
            ) : (
              <button
                type="button"
                disabled={!enVivo || orden.length === 0}
                onClick={() => {
                  setElegida(null);
                  setAviso(null);
                  setMePerdi(true);
                }}
                className="boton-primario h-12 min-w-0 flex-[1.3] px-4"
              >
                Me perdí
              </button>
            )}
            <button type="button" onClick={() => verReels()} className="boton relative h-12 min-w-0 flex-1 px-4" aria-label={`Reels${v.reels.length ? `, ${v.reels.length}` : ""}${sinVer ? ", hay nuevos" : ""}`}>
              <Reel size={18} /> Reels
              {v.reels.length > 0 && <span className="dato text-tinta-2">{v.reels.length}</span>}
              {sinVer && <span className="punto absolute top-2.5 right-3" data-late="" />}
            </button>
            <button type="button" onClick={compartirCharla} aria-label="Compartir la charla" className="boton boton-icono size-12 shrink-0">
              <Compartir size={20} />
            </button>
          </div>
        </div>
      )}

      {/* -------- Cabecera -------- */}
      {pestana === "reels" ? (
        <header className="glass-oscuro absolute inset-x-3 top-[max(env(safe-area-inset-top),8px)] z-20 flex h-12 items-center justify-between rounded-full pr-1.5 pl-1.5">
          <button type="button" onClick={() => setPestana("vivo")} className="flex h-10 items-center gap-1.5 rounded-full pr-4 pl-2 text-[15px] text-tinta">
            <Chevron size={20} className="rotate-180" /> {terminada ? "Resumen" : "Volver al vivo"}
          </button>
          <span className="dato text-tinta-2">Reels{v.reels.length ? ` · ${v.reels.length}` : ""}</span>
          <button type="button" onClick={compartirCharla} aria-label="Compartir la charla" className="grid size-10 place-items-center rounded-full text-tinta">
            <Compartir size={20} />
          </button>
        </header>
      ) : (
        <header className="absolute inset-x-0 top-0 z-20 flex h-[calc(max(env(safe-area-inset-top),6px)+48px)] items-end justify-between gap-2 bg-noche px-4">
          <div className="flex h-12 min-w-0 items-center gap-2.5">
            <Link href="/" aria-label="LiveGuide, inicio" className="-ml-1 grid size-9 shrink-0 place-items-center rounded-full">
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
                <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.6" />
                <circle cx="12" cy="12" r="4" fill="currentColor" />
              </svg>
            </Link>
            {/* Con la conexión en problemas el lugar es para decirlo: el código se esconde. */}
            {(v.senal === "conectado" || !enVivo) && (
              <>
                <span className="dato tracking-[0.14em] text-tinta-2" aria-label={`Código ${codigo}`}>
                  {codigo}
                </span>
                <span className="h-3 w-px shrink-0 bg-linea-2" />
              </>
            )}
            {pillVivo}
          </div>
          <div className="flex h-12 items-center">
            <IndicadorConexion store={store} alAbrir={() => setDiagnostico(true)} />
          </div>
        </header>
      )}

      {/* -------- Pantalla completa -------- */}
      <AnimatePresence>
        {!mundo && (grande || inmersivoAuto) && slide && v.paleta && pestana === "vivo" && (
          <Inmersivo
            key="inmersivo"
            store={store}
            slide={slide}
            paleta={v.paleta}
            fuente={fuente}
            conSubtitulos={enVivo}
            alCerrar={inmersivoAuto ? undefined : () => setGrande(false)}
            arriba={
              <div className="flex items-center gap-2">
                <span className="glass-oscuro flex h-11 items-center rounded-full px-4">{pillVivo}</span>
                {enVivo && !siguiendo && (
                  <button type="button" onClick={volverAlVivo} className="boton-primario px-4 text-[14px]">
                    <span className="size-2 rounded-full bg-vivo" /> Volver al vivo
                  </button>
                )}
              </div>
            }
          />
        )}
      </AnimatePresence>

      {/* -------- Me perdí: el último reel, rápido; si todavía no hay reels, las últimas ideas -------- */}
      {mePerdi && enVivo && momentos.length > 0 && <MePerdiConSub store={store} momentos={momentos} alCerrar={cerrarMePerdi} />}
      <AnimatePresence>
        {mePerdi && enVivo && momentos.length === 0 && (
          <div key="repaso" className="absolute inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Me perdí">
            <motion.button type="button" aria-label="Cerrar" onClick={cerrarMePerdi} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-noche/75" />
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="plano relative max-h-[82%] overflow-y-auto rounded-t-[28px] border-b-0 px-5 pt-5 pb-[max(env(safe-area-inset-bottom),16px)]"
            >
              <p className="dato text-tinta-2">Lo último, en corto</p>
              <ol className="mt-2 divide-y divide-linea">
                {ultimas.map((s, i) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        ir(s.id);
                        cerrarMePerdi();
                      }}
                      className="flex w-full items-start gap-4 py-3.5 text-left"
                    >
                      <span className="dato w-16 shrink-0 pt-1 text-tinta-3">{i === 0 ? "Ahora" : i === 1 ? "Antes" : "Y antes"}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[18px] leading-[1.15] tracking-[-0.02em]">{s.titulo}</span>
                        {s.idea && <span className="mt-1 line-clamp-3 block text-[14px] leading-snug text-tinta-2">{s.idea}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-[13px] leading-snug text-tinta-3">Cuando el speaker cierre una idea vas a tener acá el reel para verla en 20 segundos.</p>
              <button type="button" onClick={cerrarMePerdi} className="boton-primario boton-g mt-4 w-full">
                <span className="size-2 rounded-full bg-vivo" /> Volver al vivo
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {diagnostico && (
        <Diagnostico
          store={store}
          codigo={codigo}
          alCerrar={() => setDiagnostico(false)}
          alReintentar={() => store.despachar({ tipo: "reintentar", forzar: true })}
        />
      )}

      {/* -------- Nota corta -------- */}
      <AnimatePresence>
        {nota && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="absolute bottom-[max(calc(env(safe-area-inset-bottom)+84px),96px)] left-1/2 z-[60] -translate-x-1/2 rounded-full bg-tinta px-4 py-2 text-[14px] font-medium text-noche"
          >
            {nota}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

const selSub = (s: EstadoRecepcion) => s.sub;
/** «Me perdí» con los subtítulos en vivo: se suscribe acá para no redibujar toda la pantalla con cada palabra. */
function MePerdiConSub({ store, momentos, alCerrar }: { store: ReturnType<typeof useCharla>; momentos: ComponentProps<typeof MePerdi>["momentos"]; alCerrar: () => void }) {
  const sub = useStore(store, selSub);
  return <MePerdi momentos={momentos} sub={sub} alCerrar={alCerrar} />;
}
