"use client";

import Link from "next/link";
import { Generado } from "@/design/icons";
import { useCharlas } from "./CharlasContexto";
import { Pantalla, useEscenario, type EstadoEscenario } from "./Escenario";
import { LineaDeVoz } from "./LineaDeVoz";

/**
 * Primera pantalla del inicio. El protagonista es el producto: lo que «dice» la voz se
 * escribe en mono, viaja por una línea blanca que cruza la pantalla y esa misma línea se
 * pliega para hacer el marco de la slide, que es el motor de verdad corriendo.
 *
 * Composición: título arriba a la izquierda; la línea de borde a borde; de la línea cuelgan
 * las dos entradas (izquierda) y la pantalla (derecha). En celular todo va en una columna.
 */

const COLUMNA = "mx-auto w-full max-w-[1440px] px-4 md:px-10";

/** Lo que se está diciendo, como lo ve el motor: texto que llega palabra por palabra. */
function Subtitulo({ e }: { e: EstadoEscenario }) {
  const { c, dicha, reducido } = e;
  const hablando = !reducido && c.palabras < dicha.palabras.length;
  return (
    <div className="flex items-end gap-4 md:gap-5">
      <p className="dato flex h-[1.2rem] shrink-0 items-center gap-2 text-tinta-3">
        <span className="punto" data-late={hablando || undefined} data-apagado={hablando ? undefined : true} />
        Voz
      </p>
      <p className="sr-only">Subtítulo de ejemplo: {dicha.frase}</p>
      <p
        aria-hidden
        className="flex h-[2lh] min-w-0 flex-1 flex-col justify-end overflow-hidden font-mono text-[12px] leading-[1.55] font-light tracking-[-0.01em] text-tinta md:text-[13px] xl:h-[1lh]"
      >
        <span className="block">
          {(reducido ? dicha.palabras : dicha.palabras.slice(0, c.palabras)).map((p, i) => (
            <span key={`${c.hablando}:${i}`} className={i === c.palabras - 1 && !reducido ? "motion-safe:animate-[palabra_.28s_ease-out]" : undefined}>
              {p.txt}{" "}
            </span>
          ))}
          {hablando && <span className="inline-block h-[0.95em] w-[0.5em] translate-y-[0.12em] animate-pulse bg-tinta" />}
        </span>
      </p>
    </div>
  );
}

/** En qué anda el motor ahora mismo. */
function Motor({ e, className = "" }: { e: EstadoEscenario; className?: string }) {
  return (
    <p aria-hidden className={`dato flex items-center gap-2 text-tinta-2 ${className}`}>
      <Generado size={15} className={`shrink-0 text-tinta ${e.generando ? "generando" : ""}`} />
      {e.estado}
    </p>
  );
}

/** Solo aparece si de verdad hay charlas saliendo ahora. */
function EnVivoAhora({ className = "" }: { className?: string }) {
  const { charlas } = useCharlas();
  const n = charlas.length;
  if (n === 0) return null;
  return (
    <a href="#en-vivo" className={`group flex items-center gap-2.5 text-[14px] text-tinta-2 transition-colors hover:text-tinta ${className}`}>
      <span className="punto-vivo" data-late />
      <span>{n === 1 ? "1 charla en vivo ahora" : `${n} charlas en vivo ahora`}</span>
      <span className="text-tinta underline decoration-white/30 underline-offset-4 group-hover:decoration-white">Entrar</span>
    </a>
  );
}

function Entradas({ className = "" }: { className?: string }) {
  return (
    <div className={`flex gap-2.5 ${className}`}>
      <Link href="/vivo" className="boton-primario h-12 px-6 text-[16px]">
        Dar una charla
      </Link>
      <a href="#entrar" className="boton h-12 px-6 text-[16px]">
        Entrar con código
      </a>
    </div>
  );
}

const NOTA = "No es un video. Cada slide es código que se escribe y corre en esta página; solo la voz está guionada.";

export function Hero() {
  const { e, marco, reloj } = useEscenario();
  return (
    <section
      id="demo"
      aria-labelledby="t-hero"
      className="relative overflow-x-clip pt-[calc(env(safe-area-inset-top)+3.5rem)] pb-12 md:pt-[calc(env(safe-area-inset-top)+4rem)] md:pb-16 lg:pb-[clamp(36px,5svh,72px)]"
    >
      <div className={`${COLUMNA} pt-8 md:pt-[clamp(28px,5.5svh,76px)]`}>
        <div className="flex items-end justify-between gap-10">
          <h1 id="t-hero" className="text-[clamp(38px,5.55vw,84px)] leading-[1.01] font-light tracking-[-0.05em] lg:whitespace-nowrap">
            La presentación <br className="sm:hidden" />
            se arma <br className="max-sm:hidden" />a la velocidad <br className="sm:hidden" />
            de tu voz.
          </h1>
          <p className="dato pb-[0.9em] text-right leading-[1.9] text-tinta-3 max-lg:hidden">
            Ship BA 2026
            <br />
            Buenos Aires
          </p>
        </div>
        <Entradas className="mt-6 sm:mt-7 lg:hidden max-sm:[&>*]:h-11 max-sm:[&>*]:flex-1 max-sm:[&>*]:px-3 max-sm:[&>*]:text-[15px]" />
        <div className="mt-7 md:mt-[clamp(26px,4svh,44px)]">
          <Subtitulo e={e} />
        </div>
      </div>

      {/* La línea de voz cruza toda la pantalla; de ella cuelgan las entradas y la slide. */}
      <div className="relative mt-[26px]">
        <LineaDeVoz reloj={reloj} marco={marco} quieto={e.reducido} activo={e.aLaVista} />
        <div className={`${COLUMNA} lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-12`}>
          <div className="flex flex-col items-start gap-8 pt-9 max-lg:hidden">
            <Entradas className="flex-wrap" />
            <EnVivoAhora />
            <div className="flex max-w-[330px] flex-col gap-3.5">
              <Motor e={e} />
              <p className="text-[14px] leading-relaxed text-tinta-3">{NOTA}</p>
            </div>
          </div>
          <Pantalla
            e={e}
            marco={marco}
            className="w-full lg:w-[max(540px,min(min(100vw,1440px)_-_500px,(86svh_-_270px)*16/9))]"
          />
        </div>
      </div>

      <div className={`${COLUMNA} mt-4 flex flex-col gap-5 lg:hidden`}>
        <Motor e={e} />
        <EnVivoAhora />
        <p className="max-w-[440px] text-[14px] leading-relaxed text-tinta-3">{NOTA}</p>
      </div>
    </section>
  );
}
