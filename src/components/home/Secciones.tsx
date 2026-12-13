import Link from "next/link";
import { Aura } from "@/design/aura/Aura";
import { Flecha } from "@/design/icons";
import { reels, talks } from "@/data/demo";
import { Marca } from "./Marca";

function Titulo({ id, kicker, children, href }: { id: string; kicker: string; children: React.ReactNode; href?: string }) {
  return (
    <div className="flex items-end justify-between gap-6">
      <div>
        <p className="dato text-tinta-3">{kicker}</p>
        <h2 id={id} className="mt-3 text-[clamp(28px,3.4vw,44px)] leading-none font-light tracking-[-0.035em]">
          {children}
        </h2>
      </div>
      {href ? (
        <Link href={href} className="flex shrink-0 items-center gap-1.5 text-[15px] text-tinta-2 transition-colors hover:text-lima">
          Ver todo <Flecha size={18} />
        </Link>
      ) : null}
    </div>
  );
}

export function EnVivoAhora() {
  return (
    <section aria-labelledby="t-en-vivo" id="en-vivo" className="mx-auto w-full min-w-0 max-w-[1200px] scroll-mt-28 px-5 md:px-6">
      <Titulo id="t-en-vivo" kicker="Ahora" href="#">
        En vivo
      </Titulo>
      <ul className="-mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0">
        {talks.map((t) => (
          <li key={t.id} className="w-[78%] shrink-0 snap-start md:w-auto">
            <Link href="#" className="group block">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[22px] md:aspect-[4/5]">
                <Aura palette={t.palette} seed={t.seed} depth={0.45} still className="absolute inset-0 transition-transform duration-700 ease-salida group-hover:scale-[1.04]" />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgb(5_6_10/0.85)_100%)]" />
                <span className="glass-oscuro dato absolute top-3 left-3 flex items-center gap-1.5 rounded-full px-2.5 py-1.5">
                  {t.live ? (
                    <>
                      <span className="size-1.5 rounded-full bg-vivo" />
                      En vivo · {t.minute}
                    </>
                  ) : (
                    <>Terminó · {t.reels} reels</>
                  )}
                </span>
                <div className="absolute inset-x-4 bottom-4">
                  <p className="dato text-tinta-2">{t.topic}</p>
                  <p className="mt-1.5 text-[19px] leading-tight font-normal tracking-[-0.02em]">{t.title}</p>
                </div>
              </div>
              <div className="mt-3 flex justify-between text-[14px] text-tinta-2">
                <span>{t.speaker}</span>
                <span className="dato text-tinta-3">{t.live ? `${t.watching} mirando` : "Charla completa"}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReelsDeHoy() {
  return (
    <section aria-labelledby="t-reels" id="reels" className="mx-auto w-full min-w-0 max-w-[1200px] scroll-mt-28 px-5 md:px-6">
      <Titulo id="t-reels" kicker="Cortados solos" href="#">
        Reels de hoy
      </Titulo>
      <ul className="-mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-5 md:gap-4 md:overflow-visible md:px-0">
        {reels.map((r) => (
          <li key={r.id} className="w-[44%] shrink-0 snap-start md:w-auto">
            <Link href="#" className="group relative block aspect-[9/16] overflow-hidden rounded-[20px]">
              <Aura palette={r.palette} seed={r.seed} depth={0.7} still className="absolute inset-0 transition-transform duration-700 ease-salida group-hover:scale-[1.04]" />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(5_6_10/0.15)_0%,transparent_35%,rgb(5_6_10/0.9)_100%)]" />
              <span className="dato absolute top-3 right-3 text-tinta">{r.duration}</span>
              <div className="absolute inset-x-3.5 bottom-3.5">
                <p className="text-[16px] leading-[1.15] font-medium tracking-[-0.015em] md:text-[17px]">{r.hook}</p>
                <p className="dato mt-2 truncate text-tinta-2">
                  {r.views} · {r.talk}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const pasos = [
  { tc: "00:00", titulo: "Hablás", texto: "Un micrófono y una cámara. Nada de diapositivas preparadas." },
  { tc: "00:03", titulo: "Se genera", texto: "La IA entiende la idea que explicás y la dibuja: diagramas, 3D, controles que se tocan." },
  { tc: "00:28", titulo: "Se corta", texto: "Cuando una idea se cierra, sale un reel vertical con subtítulos. Solo." },
  { tc: "10:00", titulo: "Se consume", texto: "La charla entera queda publicada, con sus slides vivas y un hilo listo para X." },
];

export function ComoFunciona() {
  return (
    <section aria-labelledby="t-como" id="como-funciona" className="mx-auto w-full min-w-0 max-w-[1200px] scroll-mt-28 px-5 md:px-6">
      <Titulo id="t-como" kicker="Una charla, de punta a punta">
        Cómo funciona
      </Titulo>
      <ol className="relative mt-10 grid gap-10 border-l border-linea pl-6 md:grid-cols-4 md:gap-8 md:border-t md:border-l-0 md:pt-8 md:pl-0">
        {pasos.map((p, i) => (
          <li key={p.tc} className="relative">
            <span
              className={`absolute -left-[29px] top-1 size-2 rounded-full md:-top-[37px] md:left-0 ${i === 1 ? "bg-lima" : "bg-tinta"}`}
            />
            <p className="dato text-tinta-3">{p.tc}</p>
            <p className="mt-2 text-[22px] font-normal tracking-[-0.02em]">{p.titulo}</p>
            <p className="mt-2 max-w-[280px] text-[15px] leading-relaxed text-tinta-2">{p.texto}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Pie() {
  return (
    <footer className="mx-auto mt-28 max-w-[1200px] border-t border-linea px-5 pt-8 pb-32 md:px-6 md:pb-12">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <Marca />
        <p className="dato text-tinta-3">Hecho en Ship BA · 13/12/2026</p>
      </div>
    </footer>
  );
}
