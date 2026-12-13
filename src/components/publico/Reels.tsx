"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Aura } from "@/design/aura/Aura";
import { Compartir, Play } from "@/design/icons";
import type { ReelPublico } from "@/lib/publico";
import { Pausa, Silencio, Sonido } from "./iconos";

export const duracion = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function ReelPantalla({
  reel,
  n,
  total,
  sonido,
  alSonido,
  alCompartir,
}: {
  reel: ReelPublico;
  n: number;
  total: number;
  sonido: boolean;
  alSonido: () => void;
  alCompartir: (r: ReelPublico) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const barra = useRef<HTMLDivElement>(null);
  const [pausado, setPausado] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setVisible(e.isIntersecting);
        if (e.isIntersecting) {
          v.currentTime = 0;
          setPausado(false);
          void v.play().catch(() => {});
        } else v.pause();
      },
      { threshold: 0.6 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);

  // Progreso suave (timeupdate llega pocas veces por segundo).
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    const paso = () => {
      const v = video.current;
      if (v && barra.current && v.duration && Number.isFinite(v.duration)) barra.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  const alternar = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
      setPausado(false);
    } else {
      v.pause();
      setPausado(true);
    }
  };

  return (
    <li id={`reel-${reel.id}`} className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-noche-2">
      <video
        ref={video}
        src={reel.url}
        muted={!sonido}
        loop
        playsInline
        preload="metadata"
        onClick={alternar}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {/* Velo para leer el texto sobre cualquier video */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-[linear-gradient(180deg,transparent,rgb(5_6_10/0.88))]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[linear-gradient(0deg,transparent,rgb(5_6_10/0.55))]" />

      <AnimatePresence>
        {pausado && (
          <motion.div
            initial={{ opacity: 0, scale: 1.2 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="pointer-events-none absolute inset-0 grid place-items-center"
          >
            <span className="glass-oscuro grid size-20 place-items-center rounded-full text-tinta">
              <Play size={34} />
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute right-3 bottom-[max(calc(env(safe-area-inset-bottom)+28px),40px)] flex flex-col items-center gap-5">
        <button type="button" onClick={alSonido} aria-pressed={sonido} aria-label={sonido ? "Silenciar" : "Activar sonido"} className="flex flex-col items-center gap-1.5">
          <span className="glass-oscuro grid size-12 place-items-center rounded-full text-tinta">{sonido ? <Sonido size={22} /> : <Silencio size={22} />}</span>
          <span className="dato text-tinta/85">{sonido ? "Con sonido" : "Sin sonido"}</span>
        </button>
        <button type="button" onClick={() => alCompartir(reel)} aria-label="Compartir" className="flex flex-col items-center gap-1.5">
          <span className="glass-oscuro grid size-12 place-items-center rounded-full text-tinta">
            <Compartir size={22} />
          </span>
          <span className="dato text-tinta/85">Compartir</span>
        </button>
        <button type="button" onClick={alternar} aria-label={pausado ? "Reproducir" : "Pausar"} className="flex flex-col items-center gap-1.5">
          <span className="glass-oscuro grid size-12 place-items-center rounded-full text-tinta">{pausado ? <Play size={20} /> : <Pausa size={20} />}</span>
        </button>
      </div>

      <div className="pointer-events-none absolute right-20 bottom-[max(calc(env(safe-area-inset-bottom)+28px),40px)] left-5">
        <p className="dato text-tinta/75">
          Reel {total - n} de {total} · {duracion(reel.duracionMs)} · cortado en vivo
        </p>
        <p className="mt-2 text-[24px] leading-[1.1] font-normal tracking-[-0.025em] text-balance">{reel.titulo}</p>
        {reel.texto && <p className="mt-2 line-clamp-2 text-[15px] leading-snug text-tinta/80">{reel.texto}</p>}
      </div>

      <div className="absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),10px)] h-[2px] bg-tinta/15">
        <div ref={barra} className="h-full origin-left bg-tinta" style={{ transform: "scaleX(0)" }} />
      </div>
    </li>
  );
}

export function Reels({
  reels,
  foco,
  enVivo,
  alCompartir,
}: {
  reels: ReelPublico[];
  foco: string | null;
  enVivo: boolean;
  alCompartir: (r: ReelPublico) => void;
}) {
  const [sonido, setSonido] = useState(false);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!foco) return;
    document.getElementById(`reel-${foco}`)?.scrollIntoView({ block: "start" });
  }, [foco]);

  if (reels.length === 0) {
    return (
      <div className="relative h-full overflow-hidden">
        <Aura className="absolute inset-0" seed={3.1} depth={0.7} speed={0.6} />
        <div className="absolute inset-x-5 bottom-[max(calc(env(safe-area-inset-bottom)+24px),32px)]">
          <div className="glass-oscuro rounded-[28px] p-6">
            <p className="text-[28px] leading-[1.05] font-extralight tracking-[-0.035em]">
              {enVivo ? "El primer reel sale cuando cierre la primera idea." : "Esta charla no dejó reels."}
            </p>
            <p className="mt-3 text-[15px] text-tinta-2">
              {enVivo ? "Se cortan solos, con subtítulos, apenas el speaker termina de explicar algo. Te avisamos acá." : "Las ideas siguen en el resumen."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ul ref={lista} className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none]">
      {reels.map((r, i) => (
        <ReelPantalla key={r.id} reel={r} n={i} total={reels.length} sonido={sonido} alSonido={() => setSonido((s) => !s)} alCompartir={alCompartir} />
      ))}
    </ul>
  );
}
