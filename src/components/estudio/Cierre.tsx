"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Brief } from "@/lib/brief";
import { SLIDE_H, SLIDE_W, type Slide } from "@/lib/lienzo";
import { SlideVista } from "../SlideNode";
import type { EstadoCronista } from "@/core";
import { Flecha, Reel } from "@/design/icons";
import type { Cuenta } from "@/lib/db/cuenta";
import type { ReelVivo } from "@/lib/vivo";
import { estadoSubida, type Subida } from "./BandejaReels";
import { CRISTAL, Descargar, extension, Isotipo, PRINCIPAL, reloj, seg } from "./comun";

type Props = {
  segundos: number;
  temas: { id: string; titulo: string; rica: boolean }[];
  /** Las slides de la charla, para verlas de entrada (miniaturas reales, tocables). */
  slides: Slide[];
  paleta: Brief["paleta"];
  reels: ReelVivo[];
  subidas: Record<string, Subida>;
  cortandoUltimo: boolean;
  /** Con cuenta la charla quedó guardada y lo que sigue es revisarla; sin cuenta queda solo acá. */
  cuenta: Cuenta["estado"];
  guardado: EstadoCronista;
  alNueva: () => void;
  alVerTablero: () => void;
};

const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

/**
 * Cierre: «Tu charla terminó» y UN paso siguiente.
 * Con cuenta: revisar y publicar (/mis-charlas/[id]). Sin cuenta: la charla queda en esta
 * pantalla (reels para descargar) y se invita a crear una cuenta para la próxima.
 */
export function Cierre(p: Props) {
  const [abierta, setAbierta] = useState<string | null>(null);
  useEffect(() => {
    if (!abierta) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierta(null);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierta]);
  const g = p.guardado;
  const guardada = Boolean(g.charlaId) && g.fase !== "sin-guardar" && g.fase !== "inactivo";
  const guardando = guardada && (g.pendientes > 0 || p.cortandoUltimo || g.fase === "cerrando");

  let mensaje: string;
  if (guardada) mensaje = guardando ? "Se está guardando en tu cuenta. Enseguida la revisás." : "Quedó guardada en tu cuenta. Revisá las slides, elegí qué reels salen y publicala.";
  else if (g.fase === "sin-guardar") mensaje = `No se pudo guardar en tu cuenta: ${g.error ?? "error desconocido"} La charla quedó solo en esta pantalla: descargá los reels antes de salir.`;
  else mensaje = "Sin cuenta, la charla quedó solo en esta pantalla. Descargá los reels antes de salir.";

  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <header className="relative flex shrink-0 items-center px-3 pb-2 md:px-10" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
        <div className="plano flex h-12 items-center gap-2.5 rounded-full pr-4 pl-3">
          <Isotipo />
          <span className="text-[16px] font-medium tracking-[-0.02em] md:text-[17px]">liveguide</span>
          <span className="dato ml-1 text-tinta-2">Charla terminada</span>
        </div>
        <Link href="/" className={`${CRISTAL} ml-auto h-12 px-4 text-[14px]`}>
          Inicio
        </Link>
      </header>

      <main className="relative mx-auto w-full max-w-[1400px] flex-1 px-4 pt-4 md:px-10" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)" }}>
        {/* Franja compacta: lo esencial y la acción. Lo que importa (slides y reels) va abajo, a la vista. */}
        <section className="flex flex-col gap-4 border-b border-linea pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-[clamp(32px,3.6vw,52px)] leading-none font-extralight tracking-[-0.045em]">Tu charla terminó.</h1>
            <p className="dato mt-3 text-tinta-2">
              {reloj(p.segundos)} de charla · {n(p.temas.length, "slide", "slides")} · {n(p.reels.length, "reel", "reels")}
            </p>
            <p className="mt-2 max-w-[70ch] text-[14px] leading-snug text-tinta-2" aria-live="polite">
              {mensaje}
            </p>
            {guardada && g.error && !guardando && <p className="mt-1 text-[13px] text-tinta-3">Algo no se guardó: {g.error}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            {guardada ? (
              guardando ? (
                <button type="button" disabled className={`${PRINCIPAL} px-6`}>
                  Guardando…
                </button>
              ) : (
                <Link href={`/mis-charlas/${g.charlaId}`} className={`${PRINCIPAL} px-6`}>
                  Revisar y publicar
                  <Flecha size={18} />
                </Link>
              )
            ) : p.cuenta === "activa" ? null : (
              <Link href="/entrar?siguiente=/vivo" className={`${PRINCIPAL} px-6`}>
                Crear cuenta para guardar la próxima
              </Link>
            )}
            <button type="button" onClick={p.alNueva} className={`${guardada || p.cuenta !== "activa" ? CRISTAL : PRINCIPAL} px-6`}>
              Dar otra charla
            </button>
          </div>
        </section>

        <Seccion
          titulo="Slides"
          extra={
            p.temas.length > 0 && (
              <button type="button" onClick={p.alVerTablero} className="text-[14px] text-tinta-2 underline decoration-white/25 underline-offset-4 hover:text-tinta">
                Ver el tablero
              </button>
            )
          }
        >
          {p.slides.length === 0 ? (
            <p className="text-[15px] text-tinta-2">No llegó a armarse ninguna slide.</p>
          ) : (
            <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {p.slides.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => setAbierta(s.id)} className="group block w-full text-left" aria-label={`Abrir la slide «${s.titulo}»`}>
                    <Ajustada className="rounded-[14px] border border-white/10 transition-colors group-hover:border-white/30">
                      <SlideVista slide={s} paleta={p.paleta} actual={false} interactiva={false} parcial={null} fuenteLista proyeccion sinSumas />
                    </Ajustada>
                    <span className="mt-2.5 flex items-baseline gap-3">
                      <span className="dato text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                      <span className="min-w-0 flex-1 truncate text-[15px]">{s.titulo}</span>
                      {s.rica.estado === "lista" && <span className="dato text-tinta-2">Interactiva</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Seccion>

        <Seccion titulo="Reels" extra={p.cortandoUltimo && <span className="dato animate-pulse text-tinta-2">Cortando el último…</span>}>
          {p.reels.length === 0 && !p.cortandoUltimo ? (
            <p className="text-[15px] text-tinta-2">La charla fue muy corta para cortar reels.</p>
          ) : (
            <ul className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
              {[...p.reels].reverse().map((r) => (
                <li key={r.id} className="w-[200px] shrink-0">
                  <video src={r.miniatura ? r.url : `${r.url}#t=0.5`} poster={r.miniatura} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-2xl bg-noche-2 object-cover" />
                  <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug">{r.titulo}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="dato text-tinta-2">
                      {seg(r.duracionMs, 0)} · {guardada ? (p.subidas[r.id] === "publicado" ? "guardado" : p.subidas[r.id] === "subiendo" ? "guardando" : "solo acá") : estadoSubida(p.subidas[r.id], true)}
                    </span>
                    <a
                      href={r.url}
                      download={`${r.id}.${extension(r.tipo)}`}
                      aria-label={`Descargar «${r.titulo}»`}
                      className="grid size-10 place-items-center rounded-full text-tinta transition-colors hover:bg-white/10"
                    >
                      <Descargar size={17} />
                    </a>
                  </div>
                </li>
              ))}
              {p.cortandoUltimo && (
                <li className="grid aspect-[9/16] w-[200px] shrink-0 place-items-center rounded-2xl border border-dashed border-white/25 text-tinta-2">
                  <Reel size={22} />
                </li>
              )}
            </ul>
          )}
        </Seccion>
      </main>

      {abierta && p.slides.find((s) => s.id === abierta) && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 backdrop-blur md:p-10" role="dialog" aria-label="Slide">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[15px] text-tinta-2">{p.slides.find((s) => s.id === abierta)!.titulo}</span>
            <button type="button" onClick={() => setAbierta(null)} className={`${CRISTAL} h-10 px-4 text-[14px]`}>
              Cerrar
            </button>
          </div>
          <div className="grid min-h-0 flex-1 place-items-center">
            <Ajustada className="w-full max-w-[min(100%,calc((100dvh-140px)*16/9))] rounded-[18px]">
              <SlideVista slide={p.slides.find((s) => s.id === abierta)!} paleta={p.paleta} actual interactiva parcial={null} fuenteLista proyeccion sinSumas />
            </Ajustada>
          </div>
        </div>
      )}
    </div>
  );
}

function Seccion({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[19px] font-medium">{titulo}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Una slide de SLIDE_W×SLIDE_H escalada al ancho de su caja, en 16:9. */
function Ajustada({ children, className = "" }: { children: ReactNode; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setK(el.clientWidth / SLIDE_W);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className={`relative aspect-video w-full overflow-hidden bg-noche-2 ${className}`}>
      {k > 0 && (
        <div className="absolute top-0 left-0" style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${k})`, transformOrigin: "top left" }}>
          {children}
        </div>
      )}
    </div>
  );
}
