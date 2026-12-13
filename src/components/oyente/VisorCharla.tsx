"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Chevron, Compartir as IconoCompartir, Generado, Play } from "@/design/icons";
import { duracionLarga, fechaCorta, plural, reloj } from "@/lib/db/formato";
import type { CharlaCompleta } from "@/lib/db/tipos-lectura";
import { Compartir } from "./Compartir";
import { MarcoSlide } from "./MarcoSlide";

const dos = (n: number) => String(n).padStart(2, "0");

/**
 * Una charla publicada: sus slides, una por vez, en un escenario 16:9 de alto fijo
 * (nada salta al cambiar de slide), y abajo sus reels.
 *
 * La slide es interactiva: lo que se toca adentro del escenario es de la slide. Se pasa con
 * los botones, con ← → o deslizando sobre el texto de abajo. Solo la slide que se ve tiene iframe.
 */
export function VisorCharla({ charla }: { charla: CharlaCompleta }) {
  const { slides, reels } = charla;
  const [i, setI] = useState(0);
  const slide = slides[i];
  const gesto = useRef<{ x: number; y: number } | null>(null);
  const indice = useRef<HTMLOListElement>(null);

  const ir = useCallback((n: number) => setI(Math.max(0, Math.min(slides.length - 1, n))), [slides.length]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "ArrowRight") setI((a) => Math.min(slides.length - 1, a + 1));
      else if (e.key === "ArrowLeft") setI((a) => Math.max(0, a - 1));
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [slides.length]);

  // En el celular el índice es una tira horizontal: la idea que se ve queda a la vista.
  useEffect(() => {
    const lista = indice.current;
    const el = lista?.querySelector<HTMLElement>("[aria-current]");
    if (!lista || !el || lista.scrollWidth <= lista.clientWidth) return;
    lista.scrollTo({ left: el.offsetLeft - lista.offsetLeft - 16, behavior: "smooth" });
  }, [i]);

  const meta = [fechaCorta(charla.publicada_en ?? charla.empezo_en), duracionLarga(charla.duracion_s), slides.length && plural(slides.length, "slide", "slides")].filter(Boolean);

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-5 pb-14 md:px-10 md:pt-7 md:pb-24">
      <header className="flex items-start justify-between gap-5">
        <div className="min-w-0">
          <Link href="/charlas" className="dato -ml-1 inline-flex items-center gap-1 text-tinta-3 transition-colors hover:text-tinta">
            <Chevron size={14} className="rotate-180" />
            Charlas
          </Link>
          <h1 className="mt-3 text-[clamp(26px,3.2vw,44px)] leading-[1.04] font-extralight tracking-[-0.04em] text-balance">{charla.titulo || "Charla"}</h1>
          <p className="mt-2.5 text-[15px] text-tinta-2 md:text-[16px]">
            {charla.speaker?.nombre ? <span className="font-medium text-tinta">{charla.speaker.nombre}</span> : null}
            {charla.speaker?.nombre && meta.length ? <span className="text-tinta-3 max-md:hidden"> · </span> : null}
            <span className="text-tinta-3 max-md:mt-1 max-md:block">{meta.join(" · ")}</span>
          </p>
        </div>
        <Compartir
          ruta={`/c/${charla.id}`}
          titulo={charla.titulo}
          texto={charla.speaker?.nombre ? `${charla.titulo}, por ${charla.speaker.nombre}` : charla.titulo}
          etiqueta="Compartir esta charla"
          className="boton boton-ch mt-7 shrink-0 max-md:size-9 max-md:px-0 md:mt-9"
        >
          {(copiado) => (
            <>
              <IconoCompartir size={16} />
              <span className="max-md:hidden">{copiado ? "Link copiado" : "Compartir"}</span>
            </>
          )}
        </Compartir>
      </header>

      {slide ? (
        <div className="mt-6 grid gap-x-10 gap-y-7 md:mt-7 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-label="Slides" className="min-w-0">
            {/* Escenario: 16:9 siempre, y nunca más alto que la pantalla. */}
            <div className="mx-auto w-full lg:mx-0 lg:max-w-[max(560px,calc((100dvh-25rem)*16/9))]">
              <div className="relative -mx-4 aspect-video overflow-hidden bg-[#05060A] ring-1 ring-linea md:mx-0 md:rounded-[20px]">
                <MarcoSlide slide={slide} />
              </div>

              <div className="mt-3 flex items-center gap-2.5 md:mt-4">
                <button type="button" onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Slide anterior" className="boton boton-icono">
                  <Chevron size={20} className="rotate-180" />
                </button>
                <button type="button" onClick={() => ir(i + 1)} disabled={i === slides.length - 1} aria-label="Slide siguiente" className="boton boton-icono">
                  <Chevron size={20} />
                </button>
                <p className="dato ml-1.5 text-tinta-3" aria-live="polite">
                  <span className="text-tinta">{dos(i + 1)}</span> / {dos(slides.length)}
                </p>
                {slide.html_rica ? (
                  <p className="dato ml-auto flex items-center gap-1.5 text-tinta-2">
                    <Generado size={14} />
                    Interactiva<span className="max-sm:hidden"> · tocala</span>
                  </p>
                ) : null}
              </div>

              {/* Texto de la idea: alto fijo, y es la zona para deslizar en el celular. */}
              <div
                className="mt-5 min-h-[9.25rem] touch-pan-y select-none md:mt-6 lg:min-h-[4.75rem]"
                onPointerDown={(e) => {
                  gesto.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerUp={(e) => {
                  const g = gesto.current;
                  gesto.current = null;
                  if (!g) return;
                  const dx = e.clientX - g.x;
                  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - g.y) * 1.5) ir(i + (dx < 0 ? 1 : -1));
                }}
                onPointerCancel={() => {
                  gesto.current = null;
                }}
              >
                <p className="dato truncate text-tinta-3">{[slide.tema, reloj(slide.t_ms)].filter(Boolean).join(" · ")}</p>
                {/* En pantalla grande el título ya se lee en la slide. */}
                <h2 className="mt-2.5 line-clamp-2 text-[22px] leading-[1.12] font-normal tracking-[-0.025em] text-balance md:text-[26px] lg:sr-only">{slide.titulo}</h2>
                {slide.idea ? <p className="mt-2 line-clamp-3 max-w-[640px] text-[16px] leading-[1.5] text-tinta-2 lg:line-clamp-2">{slide.idea}</p> : null}
              </div>
            </div>
          </section>

          <nav aria-label="Ideas de la charla" className="min-w-0">
            <p className="dato mb-3 text-tinta-3 max-lg:hidden">Ideas</p>
            <ol
              ref={indice}
              className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 lg:block lg:border-t lg:border-linea [&::-webkit-scrollbar]:hidden"
            >
              {slides.map((s, n) => (
                <li key={s.id} className="shrink-0 lg:border-b lg:border-linea">
                  <button
                    type="button"
                    onClick={() => ir(n)}
                    aria-current={n === i ? "true" : undefined}
                    className="group flex w-[168px] items-baseline gap-3 rounded-[14px] border border-linea px-3.5 py-3 text-left transition-colors hover:border-linea-2 aria-[current]:border-tinta lg:w-full lg:rounded-none lg:border-0 lg:px-0 lg:py-3.5"
                  >
                    <span className="dato text-tinta-3 group-aria-[current]:text-tinta">{dos(n + 1)}</span>
                    <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-[1.25] text-tinta-2 group-hover:text-tinta group-aria-[current]:font-medium group-aria-[current]:text-tinta lg:text-[15px]">
                      {s.titulo}
                    </span>
                    <span className="dato text-tinta-3 max-lg:hidden">{reloj(s.t_ms)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      ) : (
        <p className="mt-10 border-t border-linea pt-8 text-[16px] text-tinta-2">Esta charla todavía no tiene slides publicadas.</p>
      )}

      {charla.descripcion ? <p className="mt-10 max-w-[680px] text-[16px] leading-relaxed text-tinta-2 md:mt-14 md:text-[17px]">{charla.descripcion}</p> : null}

      {reels.length > 0 && (
        <section aria-labelledby="t-reels" className="mt-10 md:mt-14">
          <div className="flex items-baseline justify-between border-t border-linea pt-6">
            <h2 id="t-reels" className="text-[22px] font-light tracking-[-0.03em] md:text-[26px]">
              Reels de esta charla
            </h2>
            <p className="dato text-tinta-3">{plural(reels.length, "reel", "reels")}</p>
          </div>
          <ul className="-mx-4 mt-5 flex gap-3 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:gap-4 md:px-0 [&::-webkit-scrollbar]:hidden">
            {reels.map((r) => (
              <li key={r.id} className="w-[148px] shrink-0 md:w-[188px]">
                <Link href={`/reels/${r.id}`} className="group block">
                  <div className="relative aspect-[9/16] overflow-hidden rounded-[16px] bg-noche-2 ring-1 ring-linea transition-[box-shadow] group-hover:ring-linea-2">
                    {r.miniatura_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.miniatura_url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <video src={`${r.video_url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden className="absolute inset-0 h-full w-full object-cover" />
                    )}
                    <span className="glass-oscuro absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-full py-1 pr-2.5 pl-1.5 text-[12px] text-tinta">
                      <Play size={14} />
                      {reloj(r.duracion_s * 1000)}
                    </span>
                  </div>
                  <p className="mt-2.5 line-clamp-2 text-[14px] leading-[1.3] text-tinta-2 group-hover:text-tinta">{r.titulo}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
