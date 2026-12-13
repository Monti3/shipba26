"use client";

import { useEffect, useState } from "react";
import { Play, Reel } from "@/design/icons";
import { FORMATOS_REEL } from "@/core/dominio/encuadre";
import { fijarFormatoReel, NOMBRE_FORMATO, useFormatoReel } from "@/lib/reel/formato";
import type { ReelVivo } from "@/lib/vivo";
import { Cerrar, Descargar, extension, seg, Tecla } from "./comun";
import { ALTO_FRANJA } from "./pantalla";

export type Subida = "subiendo" | "publicado" | "local";

type Props = {
  reels: ReelVivo[];
  subidas: Record<string, Subida>;
  publicoActivo: boolean;
  /** Celular: hoja que sube desde abajo, en vez de panel bajo la cámara. */
  compacto?: boolean;
  alCortar: () => void;
  alCerrar: () => void;
};

/** Bandeja de reels, a demanda: baja debajo de la cámara, sobre el tablero, sin moverlo. */
export function BandejaReels({ reels, subidas, publicoActivo, compacto = false, alCortar, alCerrar }: Props) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [cortado, setCortado] = useState(false);
  const formato = useFormatoReel();

  useEffect(() => {
    if (!cortado) return;
    const t = setTimeout(() => setCortado(false), 2500);
    return () => clearTimeout(t);
  }, [cortado]);

  return (
    <aside
      aria-label="Reels de la charla"
      className={
        compacto
          ? "absolute inset-x-0 bottom-0 z-50 flex max-h-[72dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-white/12 bg-noche-2 pb-[env(safe-area-inset-bottom,0px)]"
          : "plano absolute top-[163px] right-5 z-30 flex w-[360px] flex-col overflow-hidden rounded-[24px] shadow-[0_18px_50px_rgb(0_0_0/0.6)]"
      }
      style={compacto ? undefined : { maxHeight: `calc(100% - 163px - ${ALTO_FRANJA + 20}px)` }}
    >
      <header className="flex items-center gap-3 border-b border-white/10 py-3 pr-3 pl-5">
        <p className="text-[15px] font-medium">Reels</p>
        <span className="dato text-tinta-3">{reels.length}</span>
        <button
          type="button"
          onClick={() => {
            alCortar();
            setCortado(true);
          }}
          className="dato ml-auto rounded-full bg-white/10 px-3.5 py-2.5 text-tinta transition-colors hover:bg-white/15"
        >
          {cortado ? "Cortando…" : "Cortar ahora"}
        </button>
        <button type="button" onClick={alCerrar} aria-label="Cerrar reels (R)" className="flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full p-1.5 text-tinta-2 hover:text-tinta">
          {!compacto && <Tecla>R</Tecla>}
          <Cerrar />
        </button>
      </header>

      {/* Formato de los próximos reels. El que se está grabando termina como empezó. */}
      <div className="flex items-center gap-3 border-b border-white/10 py-2.5 pr-3 pl-5">
        <span className="dato text-tinta-3">Formato</span>
        <div role="radiogroup" aria-label="Formato de los reels" className="ml-auto flex rounded-full bg-white/[0.06] p-0.5">
          {FORMATOS_REEL.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={formato === f}
              title={f === "educativo" ? "Arriba el speaker, abajo la slide de la idea" : "El speaker a pantalla completa"}
              onClick={() => fijarFormatoReel(f)}
              className={`h-9 rounded-full px-3.5 text-[13px] transition-colors ${formato === f ? "bg-white/15 text-tinta" : "text-tinta-2 hover:text-tinta"}`}
            >
              {NOMBRE_FORMATO[f]}
            </button>
          ))}
        </div>
      </div>

      {reels.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-8 py-10 text-center">
          <span className="grid size-11 place-items-center rounded-full border border-white/15 text-tinta-2">
            <Reel size={20} />
          </span>
          <p className="text-[14px] leading-relaxed text-tinta-2">Cuando cierres una idea, el reel se corta solo y aparece acá.</p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-white/8 overflow-y-auto">
          {reels.map((r) => (
            <li key={r.id} className="p-3">
              {abierto === r.id ? (
                <video src={r.url} controls autoPlay playsInline className="mx-auto mb-3 aspect-[9/16] max-h-[52vh] rounded-2xl bg-black object-cover" />
              ) : null}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAbierto(abierto === r.id ? null : r.id)}
                  aria-label={abierto === r.id ? "Cerrar reproductor" : `Reproducir «${r.titulo}»`}
                  className="group relative h-[86px] w-[48px] shrink-0 overflow-hidden rounded-xl bg-black"
                >
                  {r.miniatura ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.miniatura} alt="" className="h-full w-full object-cover opacity-80" />
                  ) : (
                    <video src={`${r.url}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover opacity-80" />
                  )}
                  <span className="absolute inset-0 grid place-items-center text-tinta transition-colors group-hover:text-white">
                    <Play size={18} />
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[14px] leading-snug">{r.titulo}</p>
                  <p className="dato mt-1.5 text-tinta-3">
                    {seg(r.duracionMs, 0)} · {estadoSubida(subidas[r.id], publicoActivo)}
                  </p>
                </div>
                <a
                  href={r.url}
                  download={`${r.id}.${extension(r.tipo)}`}
                  aria-label={`Descargar «${r.titulo}»`}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-tinta-2 transition-colors hover:bg-white/10 hover:text-tinta"
                >
                  <Descargar />
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

export function estadoSubida(s: Subida | undefined, publicoActivo: boolean) {
  if (!publicoActivo) return "Local";
  if (s === "publicado") return "Publicado";
  if (s === "local") return "Sin publicar";
  return "Subiendo…";
}
