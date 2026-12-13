import Link from "next/link";
import { Aura } from "@/design/aura/Aura";
import { Microfono, Play } from "@/design/icons";
import { PantallaEnVivo } from "./PantallaEnVivo";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <Aura palette="acido" seed={0.7} depth={0.6} className="absolute inset-0 -z-20" />
      {/* Velo: oscurece donde va el texto para sostener el contraste sobre la lima. */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(5_6_10/0.55)_0%,rgb(5_6_10/0.2)_45%,rgb(5_6_10/0.9)_88%,#05060a_100%)] md:bg-[linear-gradient(90deg,rgb(5_6_10/0.88)_0%,rgb(5_6_10/0.55)_42%,rgb(5_6_10/0.15)_70%),linear-gradient(180deg,transparent_70%,#05060a_100%)]" />

      <div className="mx-auto grid min-h-[100svh] max-w-[1200px] items-center gap-12 px-5 pt-28 pb-16 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:px-6 md:pt-32">
        <div className="max-w-[600px]">
          <p className="dato flex items-center gap-2 text-tinta-2">
            <span className="size-1.5 animate-pulse rounded-full bg-vivo" />3 charlas en vivo · 840 personas mirando
          </p>
          <h1 className="mt-6 text-[clamp(44px,5.4vw,76px)] leading-[0.94] font-extralight tracking-[-0.045em]">
            Las charlas ya no se escuchan.
            <span className="block font-medium whitespace-nowrap">Se consumen.</span>
          </h1>
          <p className="mt-6 max-w-[460px] text-[17px] leading-relaxed text-tinta-2 md:text-lg">
            Mientras hablás, LiveGuide genera slides interactivas, corta cada idea en un reel y publica la charla
            entera. Sin preparar nada.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              href="#"
              className="flex h-13 items-center gap-2.5 rounded-full bg-lima pr-6 pl-5 text-base font-medium text-noche transition-transform hover:scale-[1.02]"
            >
              <Microfono size={20} />
              Dar una charla en vivo
            </Link>
            <Link
              href="#en-vivo"
              className="glass flex h-13 items-center gap-2.5 rounded-full pr-6 pl-5 text-base font-normal transition-colors hover:bg-white/12"
            >
              <Play size={18} />
              Ver una charla
            </Link>
          </div>
        </div>

        <PantallaEnVivo />
      </div>
    </section>
  );
}
