"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aura } from "@/design/aura/Aura";
import { Compartir, Flecha, Reel } from "@/design/icons";
import { precargarFuente } from "@/lib/documento";
import { publicoDisponible, type ReelPublico } from "@/lib/publico";
import { BarraIdeas, Inmersivo, SlideVertical, Subtitulos, useApaisado } from "./Escenario";
import { Espera } from "./Espera";
import { MePerdi } from "./MePerdi";
import { Reels } from "./Reels";
import { Resumen } from "./Resumen";
import { compartir, useCharla, useCronometro } from "./useCharla";

type Pestana = "vivo" | "reels";

/**
 * Recorrido del público (celular, vertical):
 * 1. Entra por QR → si la charla no arrancó, espera sobre el aura (sin errores crudos).
 * 2. En vivo: la slide actual ocupa la pantalla; barra de ideas tipo historias arriba,
 *    subtítulos de dos líneas abajo. Deslizar o tocar la barra para ir atrás; «Volver al vivo» siempre a mano.
 *    Girar el celular (o «Ver en grande») pone la slide 16:9 a pantalla completa.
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
  const [solida, setSolida] = useState(false);
  const [mePerdi, setMePerdi] = useState(false);
  const pestanaRef = useRef(pestana);
  useEffect(() => {
    pestanaRef.current = pestana;
  }, [pestana]);

  const alReelNuevo = useCallback((r: ReelPublico) => {
    if (pestanaRef.current === "reels") return;
    setAviso(r);
    setSinVer(true);
  }, []);
  const { conexion, estado, lienzo, reels, sub, reintentar } = useCharla(codigo, alReelNuevo);
  const reloj = useCronometro(estado.vivo ? estado.inicio : null);
  const apaisado = useApaisado();

  useEffect(() => {
    precargarFuente().then(() => setFuente(true));
  }, []);

  // Sin señal: se reintenta solo.
  useEffect(() => {
    if (conexion !== "error") return;
    const t = setTimeout(reintentar, 5000);
    return () => clearTimeout(t);
  }, [conexion, reintentar]);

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
    if (id && reels.some((r) => r.id === id)) {
      reelPedido.current = null;
      setPestana("reels");
      setFocoReel(id);
    }
  }, [reels]);

  // El estudio corta cada reel con el título de su slide: de ahí sale la idea en una frase.
  const momentos = useMemo(() => {
    const slides = Object.values(lienzo?.slides ?? {});
    return reels.map((r) => ({ ...r, idea: slides.find((s) => s.titulo === r.titulo)?.idea }));
  }, [reels, lienzo]);
  const cerrarMePerdi = useCallback(() => setMePerdi(false), []);

  const hayContenido = Boolean(lienzo?.orden.length) || reels.length > 0;
  const terminada = conexion === "conectado" && !estado.vivo && hayContenido;
  const enVivo = conexion === "conectado" && estado.vivo;

  const fase = terminada ? "fin" : "vivo";
  const vigente = eleccion?.fase === fase ? eleccion : null;
  const elegida = vigente?.id ?? null;
  const grande = vigente?.grande ?? false;
  const setElegida = (id: string | null) => setEleccion({ id, grande, fase });
  const setGrande = (g: boolean) => setEleccion({ id: elegida, grande: g, fase });

  const orden = lienzo?.orden ?? [];
  const idVista = elegida ?? (terminada ? null : (lienzo?.actual ?? orden[orden.length - 1] ?? null));
  const slide = idVista && lienzo ? (lienzo.slides[idVista] ?? null) : null;
  const siguiendo = enVivo && (!elegida || elegida === lienzo?.actual);

  // Dirección de la transición (adelante / atrás).
  const indice = idVista ? orden.indexOf(idVista) : -1;
  const [nav, setNav] = useState({ i: indice, dir: 1 });
  if (nav.i !== indice) setNav({ i: indice, dir: indice >= nav.i ? 1 : -1 });
  const direccion = nav.i !== indice ? (indice >= nav.i ? 1 : -1) : nav.dir;

  const ir = (id: string) => setElegida(enVivo && id === lienzo?.actual ? null : id);
  const mover = (d: 1 | -1) => {
    const j = indice + d;
    if (j >= 0 && j < orden.length) ir(orden[j]);
  };

  const url = typeof window !== "undefined" ? `${window.location.origin}/s/${codigo}` : "";
  const compartirCharla = async () => {
    const r = await compartir({ titulo: "LiveGuide · charla en vivo", texto: enVivo ? "Estoy siguiendo esta charla en vivo:" : "Mirá esta charla:", url });
    if (r === "copiado") setNota("Link copiado");
  };
  const compartirReel = async (reel: ReelPublico) => {
    const r = await compartir({ titulo: reel.titulo, texto: `«${reel.titulo}», un reel de la charla`, url: `${url}?reel=${encodeURIComponent(reel.id)}` });
    if (r === "copiado") setNota("Link copiado");
  };
  const verReel = (id: string) => {
    setPestana("reels");
    setFocoReel(id);
    setSinVer(false);
    setAviso(null);
  };

  if (!publicoDisponible) return <Espera codigo={codigo} conexion="sin-servicio" alReintentar={reintentar} />;
  if (!hayContenido && !enVivo) return <Espera codigo={codigo} conexion={conexion === "conectado" ? "esperando" : conexion} alReintentar={reintentar} />;

  const pillVivo = enVivo ? (
    <span className="dato flex items-center gap-2 text-tinta">
      <span className="relative grid size-2 place-items-center">
        <span className="absolute size-2 animate-ping rounded-full bg-vivo/70" />
        <span className="relative size-2 rounded-full bg-vivo" />
      </span>
      En vivo{reloj ? ` · ${reloj}` : ""}
    </span>
  ) : (
    <span className="dato text-tinta-3">Terminó</span>
  );

  // Celular acostado: la slide sola, a pantalla completa.
  const inmersivoAuto = apaisado && pestana === "vivo" && slide && lienzo;

  return (
    <div className="relative h-dvh overflow-hidden bg-noche">
      {/* -------- Contenido -------- */}
      {pestana === "reels" ? (
        <div className="absolute inset-0">
          <Reels reels={reels} foco={focoReel} enVivo={!terminada} alCompartir={compartirReel} />
        </div>
      ) : terminada && !slide ? (
        <div className="absolute inset-0">
          <Resumen alDesplazar={(y) => setSolida(y > 300)} lienzo={lienzo} reels={reels} alAbrirIdea={(id) => (setSolida(false), setElegida(id))} alVerReel={verReel} alCompartir={compartirCharla} />
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col px-3 pt-[calc(max(env(safe-area-inset-top),8px)+56px)] pb-[max(env(safe-area-inset-bottom),14px)]">
          {orden.length > 0 && (
            <div className="px-1">
              <BarraIdeas orden={orden} vista={idVista} actual={lienzo?.actual ?? null} enVivo={enVivo} alElegir={ir} />
              <div className="mt-1.5 flex items-center justify-between">
                {terminada ? (
                  <button type="button" onClick={() => setElegida(null)} className="dato flex items-center gap-1.5 text-tinta-2">
                    <Flecha size={14} className="rotate-180" /> Resumen
                  </button>
                ) : (
                  pillVivo
                )}
                <span className="dato text-tinta-3">
                  Idea {indice + 1} de {orden.length}
                </span>
              </div>
            </div>
          )}

          <div
            className="relative mt-3 min-h-0 flex-1"
            onPointerDown={(e) => {
              (e.currentTarget as HTMLDivElement).dataset.x = String(e.clientX);
              (e.currentTarget as HTMLDivElement).dataset.y = String(e.clientY);
            }}
            onPointerUp={(e) => {
              const d = (e.currentTarget as HTMLDivElement).dataset;
              if (!d.x) return;
              const dx = e.clientX - Number(d.x);
              const dy = e.clientY - Number(d.y);
              delete d.x;
              if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) mover(dx < 0 ? 1 : -1);
            }}
          >
            <AnimatePresence initial={false} custom={direccion} mode="popLayout">
              {slide && lienzo ? (
                <motion.div
                  key={slide.id}
                  custom={direccion}
                  variants={{
                    entra: (d: number) => ({ opacity: 0, x: d * 60, scale: 0.97 }),
                    quieta: { opacity: 1, x: 0, scale: 1 },
                    sale: (d: number) => ({ opacity: 0, x: d * -60, scale: 0.97 }),
                  }}
                  initial="entra"
                  animate="quieta"
                  exit="sale"
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0"
                >
                  <SlideVertical slide={slide} paleta={lienzo.paleta} fuente={fuente} alExpandir={() => setGrande(true)} />
                </motion.div>
              ) : (
                <motion.div key="escuchando" exit={{ opacity: 0 }} className="absolute inset-0 overflow-hidden rounded-[28px]">
                  <Aura className="absolute inset-0" seed={2.4} depth={0.62} />
                  <div className="absolute inset-x-3 bottom-3">
                    <div className="glass-oscuro rounded-[22px] p-5">
                      {pillVivo}
                      <p className="mt-3 text-[26px] leading-[1.05] font-extralight tracking-[-0.035em]">Escuchando la primera idea.</p>
                      <p className="mt-2 text-[14px] leading-snug text-tinta-2">La slide aparece acá apenas el speaker la explique.</p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {enVivo && !siguiendo && (
                <motion.button
                  type="button"
                  onClick={() => setElegida(null)}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  className="absolute bottom-4 left-1/2 z-10 flex h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-lima pr-5 pl-4 font-medium whitespace-nowrap text-noche shadow-[0_10px_30px_-8px_rgb(0_0_0/0.6)]"
                >
                  <span className="size-2 rounded-full bg-vivo" />
                  Volver al vivo
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {enVivo && (
            <Subtitulos sub={sub} className="mt-3 px-2 text-[17px]" />
          )}
          {enVivo && reels.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setElegida(null);
                setAviso(null);
                setMePerdi(true);
              }}
              className="mt-3 h-13 w-full shrink-0 rounded-full bg-lima text-[17px] font-medium text-noche"
            >
              Me perdí
            </button>
          )}
        </div>
      )}

      {/* -------- Cabecera: pestañas tipo «Siguiendo / Para vos» -------- */}
      <header
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex h-[calc(max(env(safe-area-inset-top),8px)+52px)] items-end justify-between px-4 pb-2 transition-colors duration-300 ${
          solida && pestana === "vivo" && terminada && !slide ? "border-b border-linea bg-noche" : "border-b border-transparent"
        }`}
      >
        <Link href="/" aria-label="LiveGuide, inicio" className="pointer-events-auto grid size-10 place-items-center">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden className="drop-shadow">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.6" />
            <circle cx="12" cy="12" r="4" fill="var(--color-lima)" />
          </svg>
        </Link>
        <nav aria-label="Secciones" className="pointer-events-auto flex items-center gap-6 [text-shadow:0_1px_12px_rgb(0_0_0/0.5)]">
          {(["vivo", "reels"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                if (p === "reels") {
                  setSinVer(false);
                  setAviso(null);
                } else if (terminada && pestana === "vivo") setElegida(null);
                setPestana(p);
              }}
              aria-current={pestana === p ? "page" : undefined}
              className="relative flex h-10 items-center text-[16px] text-tinta/60 aria-[current=page]:font-medium aria-[current=page]:text-tinta"
            >
              {p === "vivo" ? (terminada ? "Resumen" : "En vivo") : `Reels${reels.length ? ` ${reels.length}` : ""}`}
              {p === "reels" && sinVer && <span className="absolute top-1.5 -right-2.5 size-2 rounded-full bg-lima" />}
              {pestana === p && <motion.span layoutId="pestana" className="absolute inset-x-1 bottom-0.5 h-[2px] rounded-full bg-tinta" />}
            </button>
          ))}
        </nav>
        <button type="button" onClick={compartirCharla} aria-label="Compartir la charla" className="pointer-events-auto grid size-10 place-items-center text-tinta [filter:drop-shadow(0_1px_8px_rgb(0_0_0/0.5))]">
          <Compartir size={22} />
        </button>
      </header>

      {/* -------- Aviso: salió un reel -------- */}
      <AnimatePresence>
        {aviso && pestana === "vivo" && (
          <motion.button
            type="button"
            onClick={() => verReel(aviso.id)}
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="glass-oscuro absolute inset-x-3 top-[calc(max(env(safe-area-inset-top),8px)+112px)] z-30 flex items-center gap-3 rounded-[22px] p-2.5 pr-4 text-left shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)]"
            style={{ background: "rgb(11 13 20 / 0.97)" }}
          >
            <span className="relative aspect-[9/16] w-10 shrink-0 overflow-hidden rounded-lg bg-noche-2">
              <video src={`${aviso.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="dato flex items-center gap-1.5 text-lima">
                <Reel size={13} /> Salió un reel
              </span>
              <span className="mt-0.5 block truncate text-[15px]">{aviso.titulo}</span>
            </span>
            <span className="shrink-0 rounded-full bg-lima px-3.5 py-1.5 text-[13px] font-medium text-noche">Ver</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* -------- Pantalla completa -------- */}
      <AnimatePresence>
        {(grande || inmersivoAuto) && slide && lienzo && pestana === "vivo" && (
          <Inmersivo
            key="inmersivo"
            slide={slide}
            paleta={lienzo.paleta}
            fuente={fuente}
            sub={enVivo ? sub : null}
            alCerrar={inmersivoAuto ? undefined : () => setGrande(false)}
            arriba={
              <div className="flex items-center gap-2">
                <span className="glass-oscuro flex h-11 items-center rounded-full px-4">{pillVivo}</span>
                {enVivo && !siguiendo && (
                  <button type="button" onClick={() => setElegida(null)} className="flex h-11 items-center gap-2 rounded-full bg-lima px-4 text-[14px] font-medium text-noche">
                    <span className="size-2 rounded-full bg-vivo" /> Volver al vivo
                  </button>
                )}
              </div>
            }
          />
        )}
      </AnimatePresence>

      {/* -------- Me perdí: el último reel, rápido, sin soltar el vivo -------- */}
      {mePerdi && enVivo && <MePerdi momentos={momentos} sub={sub} alCerrar={cerrarMePerdi} />}

      {/* -------- Nota corta -------- */}
      <AnimatePresence>
        {nota && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="absolute bottom-[max(calc(env(safe-area-inset-bottom)+80px),96px)] left-1/2 z-[60] -translate-x-1/2 rounded-full bg-tinta px-4 py-2 text-[14px] font-medium text-noche"
          >
            {nota}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
