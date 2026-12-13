"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Sonido, Silencio } from "@/components/publico/iconos";
import { Chevron, Compartir as IconoCompartir, Pausa } from "@/design/icons";
import { reelsPublicados } from "@/lib/db/lecturas";
import type { Pagina, ReelDelFeed } from "@/lib/db/tipos-lectura";
import { Compartir } from "./Compartir";

/**
 * Feed de reels: uno por pantalla, scroll vertical con imán.
 *
 * Rendimiento: todas las pantallas existen (son cajas livianas, así el scroll nativo no salta),
 * pero solo tres tienen <video> montado: el que se ve, el anterior y el siguiente. El que se ve
 * y el siguiente bajan enteros (`preload="auto"`); el anterior solo metadatos. Fuera de vista,
 * pausa. El progreso se pinta directo en el DOM desde un rAF: no re-renderiza nada.
 */
export function FeedReels({ inicial, primero }: { inicial: Pagina<ReelDelFeed>; primero?: ReelDelFeed | null }) {
  const [items, setItems] = useState(() => (primero ? [primero, ...inicial.items.filter((r) => r.id !== primero.id)] : inicial.items));
  const [siguiente, setSiguiente] = useState(inicial.siguiente);
  const [activo, setActivo] = useState(0);
  const [sonido, setSonido] = useState(false);
  const [pausado, setPausado] = useState(false);
  const [aviso, setAviso] = useState<"sonido" | "silencio" | null>(null);

  const carril = useRef<HTMLDivElement>(null);
  const videos = useRef(new Map<number, HTMLVideoElement>());
  const barras = useRef(new Map<number, HTMLSpanElement>());
  const cargando = useRef(false);
  const sostenido = useRef({ reloj: 0 as number | undefined, fue: false });

  /* ---- cuál se ve ---- */
  useEffect(() => {
    const raiz = carril.current;
    if (!raiz) return;
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) setActivo(Number((e.target as HTMLElement).dataset.i));
        }
      },
      { root: raiz, threshold: 0.6 },
    );
    raiz.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items.length]);

  /* ---- reproducir solo el que se ve; al salir de la pantalla (otra ruta, otra pestaña), pausa ---- */
  useEffect(() => {
    const mapa = videos.current;
    const aplicar = () => {
      for (const [i, v] of mapa) {
        if (i === activo && !pausado && !document.hidden) {
          v.play().catch(() => {});
        } else {
          v.pause();
          if (i !== activo && v.currentTime > 0) v.currentTime = 0;
        }
      }
    };
    aplicar();
    document.addEventListener("visibilitychange", aplicar);
    return () => {
      document.removeEventListener("visibilitychange", aplicar);
      for (const v of mapa.values()) v.pause();
    };
  }, [activo, pausado, items.length]);

  /* ---- progreso, sin estado ---- */
  useEffect(() => {
    let cuadro = 0;
    const pintar = () => {
      const v = videos.current.get(activo);
      const b = barras.current.get(activo);
      if (v && b && v.duration > 0) b.style.transform = `scaleX(${Math.min(1, v.currentTime / v.duration)})`;
      cuadro = requestAnimationFrame(pintar);
    };
    cuadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(cuadro);
  }, [activo]);

  /* ---- el link de la barra acompaña al reel que se ve: se puede copiar o recargar ---- */
  const idActivo = items[activo]?.id;
  useEffect(() => {
    if (!idActivo) return;
    const destino = `/reels/${idActivo}`;
    if (window.location.pathname !== destino && window.location.pathname.startsWith("/reels")) window.history.replaceState(null, "", destino);
  }, [idActivo]);

  /* ---- más reels cuando faltan tres para el final ---- */
  useEffect(() => {
    if (siguiente === null || cargando.current || activo < items.length - 3) return;
    cargando.current = true;
    reelsPublicados({ desde: siguiente, origen: inicial.origen })
      .then((p) => {
        setItems((antes) => [...antes, ...p.items.filter((r) => !antes.some((a) => a.id === r.id))]);
        setSiguiente(p.siguiente);
      })
      .catch(() => setSiguiente(null))
      .finally(() => {
        cargando.current = false;
      });
  }, [activo, items.length, siguiente, inicial.origen]);

  const ir = useCallback((i: number) => {
    const raiz = carril.current;
    if (!raiz) return;
    const tope = raiz.querySelectorAll("[data-pantalla]").length - 1;
    const n = Math.max(0, Math.min(tope, i));
    raiz.scrollTo({ top: n * raiz.clientHeight, behavior: "smooth" });
  }, []);

  const alternarSonido = useCallback(() => {
    setSonido((s) => {
      setAviso(s ? "silencio" : "sonido");
      return !s;
    });
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 700);
    return () => clearTimeout(t);
  }, [aviso, sonido]);

  /* ---- teclado (PC): ↑ ↓ o J K para moverse, espacio pausa, M sonido ---- */
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName) && e.key === " ")) return;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "arrowdown" || k === "j" || k === "pagedown") ir(activo + 1);
      else if (k === "arrowup" || k === "k" || k === "pageup") ir(activo - 1);
      else if (k === " ") setPausado((p) => !p);
      else if (k === "m") alternarSonido();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [activo, ir, alternarSonido]);

  /* ---- toque: sonido. Mantener apretado: pausa mientras dure. ---- */
  const apretar = () => {
    sostenido.current.fue = false;
    sostenido.current.reloj = window.setTimeout(() => {
      sostenido.current.fue = true;
      setPausado(true);
    }, 260);
  };
  const soltar = () => {
    window.clearTimeout(sostenido.current.reloj);
    if (sostenido.current.fue) setPausado(false);
  };
  const tocar = () => {
    if (sostenido.current.fue) {
      sostenido.current.fue = false;
      return;
    }
    if (pausado) setPausado(false);
    else alternarSonido();
  };

  if (!items.length) return <SinReels />;

  const deEjemplo = inicial.origen === "demo";

  return (
    <div className="relative mx-auto flex h-full w-full items-center justify-center md:gap-5 md:py-5">
      <div className="relative h-full w-full overflow-hidden bg-noche md:aspect-[9/16] md:w-auto md:rounded-[28px] md:ring-1 md:ring-linea">
        <div
          ref={carril}
          tabIndex={-1}
          data-carril
          aria-label="Feed de reels"
          className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-y-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((r, i) => {
            const cerca = Math.abs(i - activo) <= 1;
            const esActivo = i === activo;
            return (
              <section
                key={r.id}
                data-i={i}
                data-pantalla
                aria-label={r.titulo}
                className="relative h-full w-full snap-start snap-always overflow-hidden bg-noche [contain:strict]"
              >
                {cerca ? (
                  <video
                    ref={(el) => {
                      if (el) videos.current.set(i, el);
                      else videos.current.delete(i);
                    }}
                    src={r.video_url}
                    poster={r.miniatura_url ?? undefined}
                    muted={!sonido || !esActivo}
                    loop
                    playsInline
                    preload={i >= activo ? "auto" : "metadata"}
                    disablePictureInPicture
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : r.miniatura_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.miniatura_url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                ) : null}

                {/* Toque en el video: sonido. Es un botón de verdad para teclado y lectores. */}
                <button
                  type="button"
                  aria-label={pausado ? "Reanudar" : sonido ? "Silenciar" : "Activar el sonido"}
                  onClick={tocar}
                  onPointerDown={apretar}
                  onPointerUp={soltar}
                  onPointerLeave={soltar}
                  onPointerCancel={soltar}
                  onContextMenu={(e) => e.preventDefault()}
                  className="absolute inset-0 h-full w-full cursor-default touch-pan-y select-none outline-none"
                />

                {/* Sombra de lectura: es para que el texto se lea sobre cualquier video, no un adorno. */}
                <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-linear-to-t from-black/80 via-black/35 to-transparent" />

                {esActivo && (aviso || pausado) && (
                  <div aria-hidden className="glass-oscuro pointer-events-none absolute top-1/2 left-1/2 grid size-[72px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-tinta">
                    {pausado ? <Pausa size={28} /> : aviso === "sonido" ? <Sonido size={28} /> : <Silencio size={28} />}
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-3 px-4 pb-6 md:px-5">
                  <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-3 text-[21px] leading-[1.15] font-normal tracking-[-0.02em] text-balance text-tinta">{r.titulo}</h2>
                    <Link
                      href={`/c/${r.charla.id}`}
                      className="pointer-events-auto mt-3 -ml-1 flex max-w-full items-center gap-1 rounded-full py-1 pr-1 pl-1 text-[14px] leading-tight text-tinta"
                    >
                      <span className="min-w-0 truncate">
                        {r.speaker?.nombre ? <span className="font-medium">{r.speaker.nombre}</span> : null}
                        {r.speaker?.nombre ? <span className="text-tinta/60"> · </span> : null}
                        <span className="text-tinta/80">{r.charla.titulo}</span>
                      </span>
                      <Chevron size={16} className="shrink-0 text-tinta/70" />
                    </Link>
                  </div>
                  <div className="pointer-events-auto flex shrink-0 flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={alternarSonido}
                      aria-label={sonido ? "Silenciar" : "Activar el sonido"}
                      aria-pressed={sonido}
                      className="glass-oscuro grid size-11 place-items-center rounded-full text-tinta"
                    >
                      {sonido ? <Sonido size={20} /> : <Silencio size={20} />}
                    </button>
                    <Compartir
                      ruta={`/reels/${r.id}`}
                      titulo={r.titulo}
                      texto={`${r.titulo} · ${r.charla.titulo}`}
                      etiqueta="Compartir este reel"
                      className="glass-oscuro grid size-11 place-items-center rounded-full text-tinta"
                    >
                      {(copiado) => (copiado ? <Tilde /> : <IconoCompartir size={20} />)}
                    </Compartir>
                  </div>
                </div>

                <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                  <span
                    ref={(el) => {
                      if (el) barras.current.set(i, el);
                      else barras.current.delete(i);
                    }}
                    className="block h-full origin-left scale-x-0 bg-tinta"
                  />
                </div>
              </section>
            );
          })}

          {siguiente === null && (
            <section data-pantalla className="flex h-full w-full snap-start snap-always flex-col justify-center gap-6 px-7">
              <h2 className="text-[30px] leading-[1.05] font-extralight tracking-[-0.04em]">Viste todos los reels.</h2>
              <p className="max-w-[320px] text-[16px] leading-relaxed text-tinta-2">Cada uno sale de una charla entera, con sus slides para tocar.</p>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/charlas" className="boton-primario">
                  Ver las charlas
                </Link>
                <button type="button" onClick={() => ir(0)} className="boton">
                  Volver al primero
                </button>
              </div>
            </section>
          )}
        </div>

        {deEjemplo && (
          <p className="dato glass-oscuro pointer-events-none absolute top-[max(env(safe-area-inset-top),14px)] left-4 rounded-full px-3 py-1.5 text-tinta-2">
            Reels de ejemplo
          </p>
        )}
      </div>

      {/* PC: flechas al costado de la columna. En celular se desliza. */}
      <div className="hidden flex-col items-center gap-2.5 md:flex">
        <button type="button" onClick={() => ir(activo - 1)} disabled={activo === 0} aria-label="Reel anterior" className="boton boton-icono">
          <Chevron size={20} className="-rotate-90" />
        </button>
        <button
          type="button"
          onClick={() => ir(activo + 1)}
          disabled={siguiente !== null ? false : activo >= items.length}
          aria-label="Reel siguiente"
          className="boton boton-icono"
        >
          <Chevron size={20} className="rotate-90" />
        </button>
        <p className="dato mt-3 text-center leading-[1.9] text-tinta-3">
          ↑ ↓<br />M · espacio
        </p>
      </div>
    </div>
  );
}

const Tilde = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

function SinReels() {
  return (
    <div className="mx-auto flex h-full max-w-[560px] flex-col justify-center gap-5 px-6">
      <p className="dato text-tinta-3">Reels</p>
      <h1 className="text-[clamp(32px,6vw,52px)] leading-[1.02] font-extralight tracking-[-0.045em]">Todavía no hay reels publicados.</h1>
      <p className="text-[16px] leading-relaxed text-tinta-2">Aparecen acá cuando alguien termina una charla y publica sus ideas.</p>
      <div className="flex flex-wrap gap-2.5 pt-2">
        <Link href="/#entrar" className="boton-primario">
          Entrar a una charla
        </Link>
        <Link href="/charlas" className="boton">
          Ver las charlas
        </Link>
      </div>
    </div>
  );
}
