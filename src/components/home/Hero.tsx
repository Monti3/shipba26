import Link from "next/link";
import { Aura } from "@/design/aura/Aura";
import { Microfono, Play } from "@/design/icons";
import { SubtitulosVivos } from "./SubtitulosVivos";
import { VerCharla } from "./VerCharla";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <Aura palette="acido" seed={0.7} depth={0.6} className="absolute inset-0 -z-20" />
      {/* Velo: sostiene el contraste del texto sobre la lima sin apagar el aura. */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(5_6_10/0.45)_0%,rgb(5_6_10/0.1)_35%,rgb(5_6_10/0.55)_70%,#05060a_100%)] md:bg-[linear-gradient(90deg,rgb(5_6_10/0.75)_0%,rgb(5_6_10/0.3)_50%,transparent_80%),linear-gradient(180deg,transparent_55%,#05060a_100%)]" />

      <div className="mx-auto flex min-h-[100svh] max-w-[1200px] flex-col justify-end gap-10 px-5 pt-24 pb-28 md:gap-14 md:px-6 md:pt-32 md:pb-14">
        <div>
          <h1 className="max-w-[1000px] text-[clamp(48px,8vw,124px)] leading-[0.9] font-extralight tracking-[-0.05em]">
            Las charlas ya no se escuchan.
            <span className="block font-medium">Se consumen.</span>
          </h1>
          <div className="mt-6 flex flex-col gap-6 md:mt-8 md:flex-row md:items-end md:justify-between">
            <p className="max-w-[440px] text-[17px] leading-relaxed text-tinta/85 md:text-lg">
              Mientras hablás, LiveGuide dibuja lo que explicás, corta cada idea en un reel y publica la charla entera.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row max-sm:[&>a]:justify-center">
              <Link
                href="/vivo"
                className="flex h-13 items-center gap-2.5 rounded-full bg-lima pr-6 pl-5 text-base font-medium text-noche transition-transform hover:scale-[1.02]"
              >
                <Microfono size={20} />
                Dar una charla en vivo
              </Link>
              <VerCharla
                className="glass-oscuro hidden h-13 items-center sm:flex gap-2.5 rounded-full pr-6 pl-5 text-base transition-colors hover:bg-white/10"
              >
                <Play size={18} />
                Ver una charla
              </VerCharla>
            </div>
          </div>
        </div>
        <SubtitulosVivos />
      </div>
    </section>
  );
}
