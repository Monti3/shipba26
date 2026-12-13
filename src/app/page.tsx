import Link from "next/link";
import { CharlasEnVivo } from "@/components/home/CharlasEnVivo";
import { CharlasProveedor } from "@/components/home/CharlasContexto";
import { EntrarConCodigo } from "@/components/home/EntrarConCodigo";
import { Hero } from "@/components/home/Hero";
import { Marca } from "@/components/home/Marca";
import { Nav } from "@/components/home/Nav";

/**
 * Inicio. Negro, blanco y gris, y un solo motivo: la línea de voz. En la primera pantalla
 * cruza de borde a borde y se pliega en el marco de la slide (el motor andando de verdad);
 * en «Cómo funciona» vuelve como el recorrido de la señal, con un nodo por paso.
 * Las secciones se separan con aire, no con rayas.
 */

const COLUMNA = "mx-auto w-full max-w-[1440px] px-4 md:px-10";
const TITULO = "text-[clamp(30px,3.3vw,48px)] leading-[1.04] font-extralight tracking-[-0.04em] text-balance";
const ROTULO = "dato mb-5 text-tinta-3";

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

const HECHO_CON = "Claude · Supabase · Vercel · Next.js · three.js · ElevenLabs";

export default function Inicio() {
  return (
    <CharlasProveedor>
      <Nav />

      <main>
        <Hero />

        {/* ---- Público: entrar ---- */}
        <section aria-labelledby="t-entrar">
          <div className={`${COLUMNA} grid gap-x-20 gap-y-14 py-16 md:py-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]`}>
            <div id="entrar" className="flex scroll-mt-24 flex-col gap-6">
              <div>
                <p className={ROTULO}>Si estás en la sala</p>
                <h2 id="t-entrar" className={TITULO}>
                  Entrar a una charla
                </h2>
              </div>
              <div className="max-w-[560px]">
                <EntrarConCodigo />
              </div>
              <p className="max-w-[440px] text-[15px] leading-relaxed text-tinta-3">
                Sin cuenta y sin instalar nada. Si escaneás el QR de la pantalla, entrás directo.
              </p>
            </div>
            <div id="en-vivo" className="scroll-mt-24 lg:pt-[2.1rem]">
              <CharlasEnVivo />
            </div>
          </div>
        </section>

        {/* ---- Cómo funciona: la misma línea, ahora como recorrido de la señal ---- */}
        <section id="como-funciona" aria-labelledby="t-como" className="scroll-mt-16 overflow-x-clip">
          <div className={`${COLUMNA} py-16 md:py-28`}>
            <div className="flex items-end justify-between gap-x-16 gap-y-5 max-lg:flex-col max-lg:items-start">
              <div>
                <p className={ROTULO}>Cómo funciona</p>
                <h2 id="t-como" className={`${TITULO} max-w-[680px]`}>
                  Seis cosas pasan entre que lo decís y que alguien lo toca
                </h2>
              </div>
              <p className="dato pb-2 text-tinta-3">De la voz a la mano · en ese orden</p>
            </div>
            <ol className="relative mt-14 grid max-lg:gap-y-10 max-lg:border-l max-lg:border-linea-2 lg:mt-20 lg:grid-cols-6 lg:gap-x-8">
              <span aria-hidden className="absolute top-0 left-1/2 h-px w-screen -translate-x-1/2 bg-linea-2 max-lg:hidden" />
              {PASOS.map(([paso, que, donde], i) => (
                <li key={paso} className="relative max-lg:pl-7 lg:pt-9">
                  <span aria-hidden className="absolute size-[7px] rounded-full bg-tinta max-lg:top-[5px] max-lg:-left-[4px] lg:-top-[3px] lg:left-0" />
                  <p className="dato flex gap-3 text-tinta-3">
                    <span className="text-tinta">{String(i + 1).padStart(2, "0")}</span>
                    {donde}
                  </p>
                  <h3 className="mt-4 text-[21px] leading-tight font-normal tracking-[-0.02em] text-tinta">{paso}</h3>
                  <p className="mt-2.5 max-w-[460px] text-[15px] leading-relaxed text-tinta-2">{que}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---- Para quién ---- */}
        <section id="para-quien" aria-label="Para quién" className="scroll-mt-16">
          <div className={`${COLUMNA} flex flex-col gap-20 py-16 md:gap-28 md:py-28`}>
            {ROLES.map((r) => (
              <div key={r.quien} className="grid gap-x-20 gap-y-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <div>
                  <p className={ROTULO}>
                    {r.quien} · {r.donde}
                  </p>
                  <h2 className={TITULO}>{r.titulo}</h2>
                </div>
                <dl className="lg:pt-[2.1rem]">
                  {r.filas.map(([que, como]) => (
                    <div key={que} className="grid gap-x-8 gap-y-1 border-t border-linea py-5 sm:grid-cols-[170px_1fr]">
                      <dt className="text-[16px] font-normal text-tinta">{que}</dt>
                      <dd className="text-[16px] leading-relaxed text-tinta-2">{como}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        {/* ---- Cierre ---- */}
        <section aria-labelledby="t-cierre">
          <div className={`${COLUMNA} flex flex-col gap-9 py-20 md:py-32`}>
            <h2 id="t-cierre" className="text-[clamp(38px,6.4vw,104px)] leading-[1] font-light tracking-[-0.055em]">
              Abrí el micrófono. <br />
              Lo demás se arma solo.
            </h2>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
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
        <div className={`${COLUMNA} flex flex-col gap-x-10 gap-y-5 py-8 lg:flex-row lg:items-center`}>
          <Marca />
          <p className="text-[14px] text-tinta-3">
            <span className="text-tinta-2">Hecho con</span> {HECHO_CON}
          </p>
          <p className="dato text-tinta-3 lg:ml-auto">Ship BA 2026 · Buenos Aires</p>
        </div>
      </footer>
    </CharlasProveedor>
  );
}
