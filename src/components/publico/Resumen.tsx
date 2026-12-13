"use client";

import { motion } from "motion/react";
import { Aura } from "@/design/aura/Aura";
import { Compartir, Flecha, Generado, Play } from "@/design/icons";
import type { LienzoPublico, ReelPublico } from "@/lib/publico";
import { ricaLista } from "./Escenario";
import { duracion } from "./Reels";

/** La charla terminó: qué se lleva el público. Las ideas en orden, los reels y el link para pasarla. */
export function Resumen({
  lienzo,
  reels,
  alAbrirIdea,
  alVerReel,
  alCompartir,
  alDesplazar,
}: {
  alDesplazar?: (y: number) => void;
  lienzo: LienzoPublico | null;
  reels: ReelPublico[];
  alAbrirIdea: (id: string) => void;
  alVerReel: (id: string) => void;
  alCompartir: () => void;
}) {
  const ideas = (lienzo?.orden ?? []).map((id) => lienzo!.slides[id]).filter(Boolean);
  const temas = [...new Set(ideas.map((s) => s.tema))];
  const enReels = [...reels].reverse();

  return (
    <div onScroll={(e) => alDesplazar?.(e.currentTarget.scrollTop)} className="h-full overflow-y-auto overscroll-contain pb-[max(env(safe-area-inset-bottom),24px)] [scrollbar-width:none]">
      <section className="relative h-[62dvh] min-h-[440px] overflow-hidden">
        <Aura className="absolute inset-0" seed={5.3} depth={0.5} speed={0.5} />
        <div className="absolute inset-x-4 bottom-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="glass-oscuro rounded-[30px] p-6"
          >
            <p className="dato text-tinta-2">La charla terminó</p>
            <h1 className="mt-3 text-[36px] leading-[1.0] font-extralight tracking-[-0.045em] text-balance">
              {ideas.length ? `${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}${reels.length ? ` y ${reels.length} ${reels.length === 1 ? "reel" : "reels"}` : ""}, para volver a ver.` : "Gracias por estar."}
            </h1>
            {temas.length > 0 && <p className="mt-3 line-clamp-2 text-[15px] leading-snug text-tinta-2">{temas.join(" · ")}</p>}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={alCompartir} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-lima font-medium text-noche">
                <Compartir size={18} /> Compartir la charla
              </button>
              {reels.length > 0 && (
                <button
                  type="button"
                  onClick={() => alVerReel(reels[reels.length - 1].id)}
                  aria-label="Ver los reels"
                  className="grid size-12 place-items-center rounded-full bg-tinta/10 text-tinta"
                >
                  <Play size={18} />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {enReels.length > 0 && (
        <section className="mt-8">
          <h2 className="dato px-5 text-tinta-3">Reels</h2>
          <ul className="mt-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-5 px-5 [scrollbar-width:none]">
            {enReels.map((r) => (
              <li key={r.id} className="shrink-0 snap-start">
                <button type="button" onClick={() => alVerReel(r.id)} className="relative block aspect-[9/16] w-[38vw] max-w-[170px] overflow-hidden rounded-2xl bg-noche-2 text-left">
                  <video src={`${r.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 h-2/3 bg-[linear-gradient(180deg,transparent,rgb(5_6_10/0.9))]" />
                  <span className="absolute inset-x-3 bottom-3">
                    <span className="dato block text-tinta/75">{duracion(r.duracionMs)}</span>
                    <span className="mt-1 line-clamp-3 block text-[14px] leading-tight">{r.titulo}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {ideas.length > 0 && (
        <section className="mt-9 px-5">
          <h2 className="dato text-tinta-3">Las ideas, en orden</h2>
          <ol className="mt-2 divide-y divide-linea">
            {ideas.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => alAbrirIdea(s.id)} className="flex w-full items-start gap-4 py-4 text-left">
                  <span className="dato w-6 shrink-0 pt-1.5 text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[19px] leading-[1.15] tracking-[-0.02em]">{s.titulo}</span>
                    {s.idea && <span className="mt-1.5 line-clamp-2 block text-[14px] leading-snug text-tinta-2">{s.idea}</span>}
                    {ricaLista(s) && (
                      <span className="dato mt-2 flex items-center gap-1.5 text-menta">
                        <Generado size={13} /> Interactiva
                      </span>
                    )}
                  </span>
                  <Flecha size={18} className="mt-1 shrink-0 text-tinta-3" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
