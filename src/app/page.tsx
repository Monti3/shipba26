import Link from "next/link";
import { Anuncio } from "@/components/home/Anuncio";
import { CharlasEnVivo } from "@/components/home/CharlasEnVivo";
import { CharlasProveedor } from "@/components/home/CharlasContexto";
import { EntrarConCodigo } from "@/components/home/EntrarConCodigo";
import { Escenario } from "@/components/home/Escenario";
import { Marca } from "@/components/home/Marca";
import { Nav } from "@/components/home/Nav";
import { Motivo } from "@/design/Motivo";

/**
 * Inicio. Negro, blanco y gris; una sola luz: el motivo (el isotipo escuchando una voz).
 * Primera pantalla: qué es y las dos entradas (dar una charla, entrar con código).
 * Después, el producto andando de verdad, la entrada del público y cómo funciona por dentro,
 * contado con los parámetros que usa el código.
 */

const COLUMNA = "mx-auto w-full max-w-[1440px] px-4 md:px-10";
const TITULO = "text-[clamp(30px,3.3vw,48px)] leading-[1.04] font-extralight tracking-[-0.04em] text-balance";
const ROTULO = "dato mb-5 text-tinta-3";

const PROMESAS = ["Hablás y la slide se escribe sola.", "La sala la toca desde el celular.", "Cada idea queda hecha un reel."];

const HECHO_CON = ["Claude", "Supabase", "Vercel", "Next.js", "three.js", "ElevenLabs"];

const PASOS = [
  ["Voz a texto", "El navegador entrega el texto parcial mientras hablás y la frase final cuando la cerrás.", "Navegador"],
  [
    "Director",
    "Cada 5 a 8 segundos Claude Haiku lee los últimos 45 segundos de charla y decide: seguir, ampliar la slide o abrir una nueva.",
    "Servidor",
  ],
  ["Slide base", "Título, idea y puntos aparecen apenas el director decide. No espera al dibujo.", "Navegador"],
  [
    "Slide interactiva",
    "Claude Opus escribe la slide como código: HTML, CSS y JavaScript, en 2D o en 3D. Llega en streaming y corre en un iframe aislado.",
    "Servidor → iframe",
  ],
  ["Reel", "La cámara se graba por tramos. Cuando cerrás una idea se corta el archivo: ese tramo es el reel.", "Navegador → Storage"],
  ["Público", "Todo sale por Supabase Realtime, sin tablas. El celular que entra tarde recibe la charla completa.", "Supabase Realtime"],
];

const ROLES = [
  {
    quien: "Para quien habla",
    donde: "En la compu",
    titulo: "Vos explicás. Nada más.",
    filas: [
      ["Antes", "Probás cámara y micrófono. Un medidor confirma que te escucha."],
      ["En vivo", "Hablás. Slides, subtítulos y reels pasan solos, sin tocar nada."],
      ["En la pantalla", "El código de cinco letras y el QR quedan a la vista de la sala."],
    ],
  },
  {
    quien: "Para el público",
    donde: "En el celular",
    titulo: "La charla en la mano, mientras pasa.",
    filas: [
      ["La slide", "No es una imagen: es código que corre en tu celular. Se toca, se gira, se prueba."],
      ["El subtítulo", "Lo que se está diciendo, palabra por palabra."],
      ["Lo anterior", "Volvés a una slide a tu ritmo y retomás el vivo con un toque."],
    ],
  },
];

export default function Inicio() {
  return (
    <CharlasProveedor>
      <Nav />

      <main>
        {/* ---- Primera pantalla ---- */}
        <section
          aria-labelledby="t-hero"
          className="relative flex flex-col overflow-hidden border-b border-linea pt-[calc(env(safe-area-inset-top)+3.5rem)] md:min-h-[max(100svh,720px)] md:pt-[calc(env(safe-area-inset-top)+4rem)]"
        >
          <div className={`${COLUMNA} flex flex-1 flex-col`}>
            <div className="relative z-10 flex justify-center pt-5 md:pt-8">
              <Anuncio />
            </div>

            <div className="flex flex-1 items-center justify-center py-9 md:py-6">
              <Motivo className="w-[min(56vw,232px)] md:w-[clamp(240px,34svh,360px)]" />
            </div>

            <div className="relative z-10 grid items-end gap-x-16 gap-y-9 pb-9 md:grid-cols-[minmax(0,1fr)_auto] md:pb-12">
              <div>
                <h1 id="t-hero" className="text-[clamp(38px,5vw,72px)] leading-[1.02] font-light tracking-[-0.05em]">
                  La presentación <br className="md:hidden" />
                  se arma <br className="max-md:hidden" />a la velocidad <br className="md:hidden" />
                  de tu voz.
                </h1>
                <div className="mt-7 flex flex-wrap gap-2.5 md:mt-9">
                  <Link href="/vivo" className="boton-primario h-12 px-6 text-[16px]">
                    Dar una charla
                  </Link>
                  <a href="#entrar" className="boton h-12 px-6 text-[16px]">
                    Entrar con código
                  </a>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 text-[17px] leading-snug font-normal text-tinta md:pb-1 md:text-[18px]">
                {PROMESAS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="relative z-10 border-t border-linea">
            <div className={`${COLUMNA} grid grid-cols-3 items-center gap-x-6 gap-y-2.5 py-5 md:flex md:justify-between`}>
              <p className="dato text-tinta-3 max-md:col-span-3">Hecho con</p>
              {HECHO_CON.map((n) => (
                <span key={n} className="text-[15px] font-medium tracking-[-0.01em] text-tinta-3 md:text-[17px]">
                  {n}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ---- El producto andando ---- */}
        <section id="demo" aria-labelledby="t-demo" className="scroll-mt-16 border-b border-linea">
          <div className={`${COLUMNA} py-16 md:py-20`}>
            <div className="mx-auto w-full md:w-[min(100%,max(620px,calc((100svh-23rem)*16/9)))]">
              <div className="mb-7 flex items-end justify-between gap-x-12 gap-y-4 max-md:flex-col max-md:items-start md:mb-8">
                <div>
                  <p className={ROTULO}>Demo</p>
                  <h2 id="t-demo" className={TITULO}>
                    No es un video. Es el motor.
                  </h2>
                </div>
                <p className="max-w-[340px] text-[15px] leading-relaxed text-tinta-2">
                  Cada slide es código real que se escribe y corre en esta página. Solo la voz y el ritmo están guionados.
                </p>
              </div>
              <Escenario />
            </div>
          </div>
        </section>

        {/* ---- Público: entrar ---- */}
        <section aria-labelledby="t-entrar" className="border-b border-linea">
          <div className={`${COLUMNA} grid md:grid-cols-2`}>
            <div id="entrar" className="flex scroll-mt-16 flex-col gap-6 py-16 md:border-r md:border-linea md:py-24 md:pr-16">
              <div>
                <p className={ROTULO}>Si estás en la sala</p>
                <h2 id="t-entrar" className={TITULO}>
                  Entrar a una charla
                </h2>
              </div>
              <EntrarConCodigo />
              <p className="max-w-[440px] text-[15px] leading-relaxed text-tinta-3">
                Sin cuenta y sin instalar nada. Si escaneás el QR de la pantalla, entrás directo.
              </p>
            </div>
            <div id="en-vivo" className="scroll-mt-16 pb-16 md:py-24 md:pl-16">
              <CharlasEnVivo />
            </div>
          </div>
        </section>

        {/* ---- Cómo funciona ---- */}
        <section id="como-funciona" aria-labelledby="t-como" className="scroll-mt-16 border-b border-linea">
          <div className={`${COLUMNA} py-16 md:py-24`}>
            <p className={ROTULO}>Cómo funciona</p>
            <h2 id="t-como" className={`${TITULO} max-w-[760px]`}>
              Seis cosas pasan entre que lo decís y que alguien lo toca
            </h2>
            <ol className="mt-12 grid border-t border-l border-linea sm:grid-cols-2 lg:grid-cols-3">
              {PASOS.map(([paso, que, donde], i) => (
                <li key={paso} className="flex min-h-[232px] flex-col border-r border-b border-linea p-6 md:p-8">
                  <span className="dato text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-5 text-[22px] leading-tight font-normal tracking-[-0.02em] text-tinta">{paso}</h3>
                  <p className="mt-2.5 mb-6 text-[15px] leading-relaxed text-tinta-2">{que}</p>
                  <span className="dato mt-auto text-tinta-3">{donde}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---- Para quién ---- */}
        <section id="para-quien" aria-label="Para quién" className="scroll-mt-16 border-b border-linea">
          <div className={`${COLUMNA} grid md:grid-cols-2`}>
            {ROLES.map((r, i) => (
              <div key={r.quien} className={`py-16 md:py-24 ${i === 0 ? "max-md:border-b max-md:border-linea md:border-r md:border-linea md:pr-16" : "md:pl-16"}`}>
                <p className={ROTULO}>
                  {r.quien} · {r.donde}
                </p>
                <h2 className={TITULO}>{r.titulo}</h2>
                <dl className="mt-10 border-t border-linea">
                  {r.filas.map(([que, como]) => (
                    <div key={que} className="grid gap-x-6 gap-y-1 border-b border-linea py-4 sm:grid-cols-[140px_1fr]">
                      <dt className="text-[15px] font-normal text-tinta">{que}</dt>
                      <dd className="text-[15px] leading-relaxed text-tinta-2">{como}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        {/* ---- Cierre ---- */}
        <section aria-labelledby="t-cierre">
          <div className={`${COLUMNA} flex flex-col gap-8 py-20 md:flex-row md:items-end md:justify-between md:py-28`}>
            <h2 id="t-cierre" className="text-[clamp(34px,4.4vw,64px)] leading-[1.02] font-light tracking-[-0.05em]">
              Abrí el micrófono. <br />
              Lo demás se arma solo.
            </h2>
            <div className="flex flex-col gap-3 md:items-end">
              <div className="flex flex-wrap gap-2.5">
                <Link href="/vivo" className="boton-primario h-12 px-6 text-[16px]">
                  Dar una charla
                </Link>
                <a href="#entrar" className="boton h-12 px-6 text-[16px]">
                  Entrar con código
                </a>
              </div>
              <p className="dato text-tinta-3">Cámara y micrófono · Chrome de escritorio</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-linea pb-[env(safe-area-inset-bottom)]">
        <div className={`${COLUMNA} flex flex-col gap-5 py-8 md:flex-row md:items-center md:justify-between`}>
          <Marca />
          <nav aria-label="Pie" className="flex flex-wrap gap-x-7 gap-y-2 text-[14px] font-normal text-tinta-2">
            <a href="#demo" className="transition-colors hover:text-tinta">
              Demo
            </a>
            <a href="#como-funciona" className="transition-colors hover:text-tinta">
              Cómo funciona
            </a>
            <a href="#en-vivo" className="transition-colors hover:text-tinta">
              En vivo
            </a>
            <a href="#entrar" className="transition-colors hover:text-tinta">
              Entrar con código
            </a>
          </nav>
          <p className="dato text-tinta-3">Ship BA 2026 · Buenos Aires</p>
        </div>
      </footer>
    </CharlasProveedor>
  );
}
