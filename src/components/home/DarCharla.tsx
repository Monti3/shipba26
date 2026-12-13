import Link from "next/link";
import { Aura } from "@/design/aura/Aura";
import { Microfono } from "@/design/icons";

/** Entrada del speaker: el aura viva de la marca, la promesa en una línea y un solo botón. */
export function DarCharla() {
  return (
    <section
      aria-labelledby="t-dar"
      className="relative isolate flex min-h-[460px] flex-col justify-end overflow-hidden rounded-[28px] p-6 md:min-h-0 md:p-10"
    >
      <Aura palette="acido" seed={0.7} depth={0.55} className="absolute inset-0 -z-20" />
      {/* Velo: sostiene el contraste del texto abajo sin apagar el aura arriba. */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,transparent_25%,rgb(5_6_10/0.55)_62%,rgb(5_6_10/0.85)_100%)]" />

      <p className="dato glass-oscuro absolute top-5 left-5 rounded-full px-3 py-1.5 text-tinta md:top-6 md:left-6">Para quien habla</p>

      <h1 id="t-dar" className="max-w-[640px] text-[clamp(40px,5.4vw,80px)] leading-[0.95] font-extralight tracking-[-0.045em]">
        Hablá. El tablero
        <span className="block">se arma solo.</span>
      </h1>
      <p className="mt-5 max-w-[460px] text-[16px] leading-relaxed text-tinta/85 md:text-[17px]">
        Mientras explicás, LiveGuide dibuja la idea, corta cada cierre en un reel y lo manda a los celulares del público.
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Link
          href="/vivo"
          className="flex h-14 items-center gap-2.5 rounded-full bg-lima pr-7 pl-5 text-[17px] font-medium text-noche transition-transform hover:scale-[1.02]"
        >
          <Microfono size={20} />
          Dar una charla
        </Link>
        <span className="dato text-tinta-2">Cámara y micrófono · desde la compu</span>
      </div>
    </section>
  );
}
