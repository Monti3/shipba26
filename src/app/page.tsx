import Link from "next/link";
import { CharlasEnVivo } from "@/components/home/CharlasEnVivo";
import { CharlasProveedor } from "@/components/home/CharlasContexto";
import { EntrarConCodigo } from "@/components/home/EntrarConCodigo";
import { Escenario } from "@/components/home/Escenario";
import { Lamina } from "@/components/home/Lamina";
import { Marca } from "@/components/home/Marca";
import { Nav } from "@/components/home/Nav";
import { Flecha, Microfono } from "@/design/icons";

/**
 * Inicio. El hero le habla a quien da la charla (una idea, una acción) y muestra el
 * producto andando: la pantalla del proyector con una slide que se escribe sola mientras
 * corre el subtítulo. La entrada del público va aparte, con su propio título. Después, qué ve cada rol y cómo funciona el
 * tiempo real, contado con los parámetros que usa el código.
 */

const COLUMNA = "mx-auto w-full max-w-[1440px] px-4 md:px-10";
const TITULO = "text-[clamp(32px,3.6vw,52px)] leading-[1.02] font-extralight tracking-[-0.035em]";

const PUBLICO = [
  ["La slide de ahora", "No es una imagen: es código que corre en tu celular. Se toca, se gira, se prueba."],
  ["El subtítulo", "Lo que se está diciendo, palabra por palabra, mientras se dice."],
  ["Lo que va de la charla", "Volvés a una slide anterior a tu ritmo y retomás el vivo con un toque."],
  ["Los reels", "Cada idea que se cierra queda como un video corto, en su propia pestaña."],
];

const SPEAKER = [
  ["Antes", "Probás cámara y micrófono. Un medidor te confirma que te escucha."],
  ["En vivo", "Hablás. El tablero, los subtítulos y los reels pasan solos, sin tocar nada."],
  ["En la pantalla", "El código de cinco letras y el QR quedan a la vista para que la sala entre."],
];

const PASOS = [
  [
    "Voz a texto",
    "El reconocimiento de voz del navegador entrega el texto parcial mientras hablás y la frase final cuando la cerrás.",
    "Navegador del speaker",
  ],
  [
    "Director",
    "Cada 5 a 8 segundos Claude Haiku lee los últimos 45 segundos de charla junto con un resumen del tablero y decide: seguir, ampliar la slide actual o abrir una nueva. Nunca hay más de una lectura en vuelo.",
    "Servidor",
  ],
  ["Slide base", "Título, idea y puntos aparecen apenas el director decide. No espera al dibujo.", "Navegador"],
  [
    "Slide rica",
    "Si lo que explicás es un proceso, un mecanismo, una comparación, un dato o un concepto, Claude Opus escribe la slide como código: HTML, CSS y JavaScript, en 2D o en 3D con three.js. Llega en streaming y corre en un iframe aislado. Si falla, queda la base.",
    "Servidor → iframe",
  ],
  [
    "Reel",
    "La cámara se graba por tramos. Cuando cerrás una idea se corta el archivo, y ese tramo es el reel. No hay edición de video.",
    "Navegador → Storage",
  ],
  [
    "Público",
    "Todo sale por Supabase Realtime en modo broadcast, sin tablas. El celular que entra tarde saluda y recibe la foto completa de la charla.",
    "Supabase Realtime",
  ],
];

export default function Inicio() {
  return (
    <CharlasProveedor>
      <Nav />

      <main>
        {/* ---- Hero: el escenario es el producto andando; el título y la acción lo acompañan ---- */}
        <section aria-labelledby="t-hero" className="border-b border-linea">
          <div className={COLUMNA}>
            {/* En PC el ancho sale del alto de la ventana: título, escenario y subtítulo entran en la primera pantalla. */}
            <div className="mx-auto w-full md:w-[min(100%,max(620px,calc((100dvh-15.75rem)*16/9)))]">
              <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 pt-5 pb-4 md:pt-7 md:pb-5">
                <h1 id="t-hero" className="text-[clamp(28px,3.1vw,46px)] leading-[1.04] font-extralight tracking-[-0.04em] text-balance">
                  La presentación se arma a la velocidad de tu voz.
                </h1>
                <Link
                  href="/vivo"
                  className="flex h-12 shrink-0 items-center gap-2.5 rounded-2xl bg-lima pr-5 pl-4 text-[16px] font-medium text-noche transition-transform hover:scale-[1.02] active:scale-[0.99] max-md:hidden"
                >
                  <Microfono size={19} />
                  Dar una charla
                </Link>
              </div>
              <Escenario />
            </div>
          </div>

          <div className={`${COLUMNA} flex flex-col gap-x-12 gap-y-5 pt-7 pb-9 md:flex-row md:items-end md:justify-between md:pt-10 md:pb-11`}>
            <p className="max-w-[620px] text-[17px] leading-[1.55] text-tinta-2">
              Lo que explicás aparece en pantalla mientras lo explicás. LiveGuide entiende la idea, no las palabras, y la escribe como una slide que se toca: en el proyector y en el celular de cada uno.
            </p>
            <Link
              href="/vivo"
              className="flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-lima pr-6 pl-5 text-[17px] font-medium text-noche active:scale-[0.99] md:hidden"
            >
              <Microfono size={20} />
              Dar una charla
            </Link>
            <p className="dato max-w-[360px] leading-[1.7] text-tinta-3 md:text-right">
              Demostración guionada · las slides son código real corriendo en esta página; la voz y el ritmo están simulados
            </p>
          </div>
        </section>

        {/* ---- Público: entrar ---- */}
        <section aria-labelledby="t-entrar" className="border-b border-linea">
          <div className={`${COLUMNA} grid gap-x-16 gap-y-12 py-16 md:grid-cols-2 md:py-24`}>
            <div id="entrar" className="flex scroll-mt-24 flex-col gap-6">
              <div>
                <p className="dato mb-4 text-tinta-3">Si estás en la sala</p>
                <h2 id="t-entrar" className={TITULO}>
                  Entrar a una charla
                </h2>
              </div>
              <EntrarConCodigo />
              <p className="max-w-[440px] text-[15px] leading-relaxed text-tinta-3">
                Sin cuenta y sin instalar nada. Si escaneás el QR de la pantalla, entrás directo.
              </p>
            </div>
            <div id="en-vivo" className="scroll-mt-24 md:pt-[34px]">
              <CharlasEnVivo />
            </div>
          </div>
        </section>

        {/* ---- Qué ve el público ---- */}
        <section id="publico" aria-labelledby="t-publico" className="scroll-mt-16 border-b border-linea">
          <div className={`${COLUMNA} grid gap-x-16 gap-y-10 py-16 md:grid-cols-2 md:py-24`}>
            <div>
              <p className="dato mb-4 text-tinta-3">Para el público · en el celular</p>
              <h2 id="t-publico" className={TITULO}>
                La charla en la mano, mientras pasa
              </h2>
              <dl className="mt-10 border-t border-linea">
                {PUBLICO.map(([que, como]) => (
                  <div key={que} className="grid gap-x-6 gap-y-1 border-b border-linea py-4 sm:grid-cols-[180px_1fr]">
                    <dt className="text-[16px] font-normal text-tinta">{que}</dt>
                    <dd className="text-[16px] leading-relaxed text-tinta-2">{como}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="md:pt-[34px]">
              <Lamina />
              <p className="dato mt-3 text-tinta-3">Ejemplo hecho a mano · las de una charla las escribe el motor</p>
            </div>
          </div>
        </section>

        {/* ---- Qué ve quien habla ---- */}
        <section id="speaker" aria-labelledby="t-speaker" className="scroll-mt-16 border-b border-linea">
          <div className={`${COLUMNA} grid gap-x-16 gap-y-10 py-16 md:grid-cols-2 md:py-24`}>
            <div className="flex flex-col items-start">
              <p className="dato mb-4 text-tinta-3">Para quien habla · en la compu</p>
              <h2 id="t-speaker" className={TITULO}>
                Vos explicás.
                <br />
                Nada más.
              </h2>
              <p className="mt-6 max-w-[460px] text-[17px] leading-[1.55] text-tinta-2">
                No armás slides antes ni las pasás durante. Tampoco editás después: lo que dijiste ya quedó dibujado y cortado.
              </p>
              <Link
                href="/vivo"
                className="mt-8 flex h-14 items-center gap-2.5 rounded-2xl bg-lima pr-6 pl-5 text-[17px] font-medium text-noche transition-transform hover:scale-[1.02] active:scale-[0.99]"
              >
                <Microfono size={20} />
                Dar una charla
              </Link>
              <p className="dato mt-4 text-tinta-3">Cámara y micrófono · Chrome de escritorio</p>
            </div>
            <ol className="border-t border-linea md:mt-[34px]">
              {SPEAKER.map(([cuando, que]) => (
                <li key={cuando} className="grid gap-x-6 gap-y-1 border-b border-linea py-5 sm:grid-cols-[150px_1fr]">
                  <span className="dato pt-1 text-tinta-3">{cuando}</span>
                  <span className="text-[19px] leading-snug font-light text-tinta">{que}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---- Tiempo real ---- */}
        <section id="tiempo-real" aria-labelledby="t-real" className="scroll-mt-16">
          <div className={`${COLUMNA} py-16 md:py-24`}>
            <p className="dato mb-4 text-tinta-3">Tiempo real · por dentro</p>
            <h2 id="t-real" className={`${TITULO} max-w-[820px]`}>
              Seis cosas pasan entre que lo decís y que alguien lo toca
            </h2>
            <ol className="mt-12 border-t border-linea">
              {PASOS.map(([paso, que, donde], i) => (
                <li key={paso} className="grid gap-x-8 gap-y-2 border-b border-linea py-6 md:grid-cols-[48px_220px_minmax(0,1fr)_200px] md:items-baseline">
                  <span className="dato text-tinta-3 max-md:hidden">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="text-[22px] leading-tight font-light tracking-[-0.015em] text-tinta">{paso}</h3>
                  <p className="max-w-[640px] text-[16px] leading-relaxed text-tinta-2">{que}</p>
                  <span className="dato text-tinta-3 md:text-right">{donde}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-linea pb-[env(safe-area-inset-bottom)]">
        <div className={`${COLUMNA} flex flex-col gap-8 py-10 md:flex-row md:items-end md:justify-between`}>
          <div className="flex flex-col gap-3">
            <Marca />
            <p className="text-[15px] text-tinta-2">La presentación se arma a la velocidad de tu voz.</p>
          </div>
          <div className="flex flex-col gap-4 md:items-end">
            <nav aria-label="Pie" className="flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-tinta-2">
              <a href="#entrar" className="transition-colors hover:text-tinta">
                Entrar con código
              </a>
              <a href="#en-vivo" className="transition-colors hover:text-tinta">
                En vivo
              </a>
              <Link href="/vivo" className="flex items-center gap-1.5 transition-colors hover:text-tinta">
                Dar una charla <Flecha size={16} />
              </Link>
            </nav>
            <p className="dato text-tinta-3">Ship BA 2026 · Buenos Aires</p>
          </div>
        </div>
      </footer>
    </CharlasProveedor>
  );
}
