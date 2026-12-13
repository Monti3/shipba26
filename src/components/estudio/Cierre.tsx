"use client";

import Link from "next/link";
import { useState } from "react";
import { Reel } from "@/design/icons";
import type { ReelVivo } from "@/lib/vivo";
import { estadoSubida, type Subida } from "./BandejaReels";
import { Descargar, extension, Isotipo, reloj, seg } from "./comun";
import { useQR } from "./useQR";

type Props = {
  segundos: number;
  temas: { id: string; titulo: string; rica: boolean }[];
  reels: ReelVivo[];
  subidas: Record<string, Subida>;
  cortandoUltimo: boolean;
  codigo: string | null;
  publicoActivo: boolean;
  alNueva: () => void;
  alVerTablero: () => void;
};

/** Cierre de la charla: qué quedó (duración, ideas, reels) y cómo compartirla. */
export function Cierre(p: Props) {
  const { url, qr } = useQR(p.publicoActivo ? p.codigo : null, 360);
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {}
  };

  const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <header className="flex h-16 shrink-0 items-center gap-3 px-6 lg:px-10">
        <Isotipo />
        <span className="text-[17px] font-medium tracking-[-0.02em]">liveguide</span>
        <span className="dato ml-1 text-tinta-3">Charla terminada</span>
        <Link href="/" className="ml-auto text-[14px] text-tinta-2 transition-colors hover:text-tinta">
          Ir al inicio
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-[1320px] flex-1 content-center gap-12 px-6 pt-4 pb-12 lg:grid-cols-[minmax(0,1.45fr)_minmax(360px,1fr)] lg:gap-16 lg:px-10">
        <section className="min-w-0">
          <h1 className="text-[clamp(38px,3.8vw,56px)] leading-[0.98] font-extralight tracking-[-0.04em]">
            Listo. Tu charla ya
            <br />
            se puede ver y compartir.
          </h1>
          <p className="dato mt-5 text-tinta-2">
            {reloj(p.segundos)} de charla · {n(p.temas.length, "slide", "slides")} · {n(p.reels.length, "reel", "reels")}
          </p>

          <div className="mt-10 flex items-baseline justify-between">
            <h2 className="text-[17px] font-medium">Reels</h2>
            {p.cortandoUltimo && <span className="dato animate-pulse text-tinta-3">Cortando el último…</span>}
          </div>
          {p.reels.length === 0 && !p.cortandoUltimo ? (
            <p className="mt-4 text-[15px] text-tinta-3">La charla fue muy corta para cortar reels.</p>
          ) : (
            <ul className="mt-4 flex gap-4 overflow-x-auto pb-3">
              {[...p.reels].reverse().map((r) => (
                <li key={r.id} className="w-[150px] shrink-0">
                  <video src={`${r.url}#t=0.5`} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-2xl bg-noche-2 object-cover" />
                  <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug">{r.titulo}</p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="dato text-tinta-3">
                      {seg(r.duracionMs, 0)} · {estadoSubida(p.subidas[r.id], p.publicoActivo)}
                    </span>
                    <a
                      href={r.url}
                      download={`${r.id}.${extension(r.tipo)}`}
                      aria-label={`Descargar «${r.titulo}»`}
                      className="grid size-8 place-items-center rounded-full text-tinta-2 transition-colors hover:bg-white/8 hover:text-lima"
                    >
                      <Descargar size={17} />
                    </a>
                  </div>
                </li>
              ))}
              {p.cortandoUltimo && (
                <li className="grid aspect-[9/16] w-[150px] shrink-0 place-items-center rounded-2xl border border-dashed border-white/15 text-tinta-3">
                  <Reel size={22} />
                </li>
              )}
            </ul>
          )}
        </section>

        <section className="flex min-w-0 flex-col gap-9">
          <div>
            <h2 className="text-[17px] font-medium">Link público</h2>
            {p.publicoActivo && url ? (
              <div className="mt-4 flex items-center gap-5">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR del link público" className="size-[104px] shrink-0 rounded-xl" />
                ) : (
                  <span className="size-[104px] shrink-0 rounded-xl bg-white/5" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-mono text-[15px] text-lima">{url.replace(/^https?:\/\//, "")}</p>
                  <button
                    type="button"
                    onClick={copiar}
                    className="mt-3 h-11 rounded-full bg-lima px-5 text-[15px] font-medium text-noche transition-[filter] hover:brightness-105"
                  >
                    {copiado ? "Copiado" : "Copiar link"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-[15px] text-tinta-3">Público desactivado: la charla quedó solo en esta pantalla. Descargá los reels.</p>
            )}
          </div>

          <div className="min-h-0">
            <h2 className="text-[17px] font-medium">Lo que se armó</h2>
            {p.temas.length === 0 ? (
              <p className="mt-3 text-[15px] text-tinta-3">No llegó a armarse ninguna slide.</p>
            ) : (
              <ol className="mt-3 max-h-[260px] divide-y divide-linea overflow-y-auto border-y border-linea">
                {p.temas.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-4 py-2.5">
                    <span className="dato w-6 text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1 truncate text-[15px]">{t.titulo}</span>
                    {t.rica && <span className="dato text-tinta-3">Interactiva</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={p.alVerTablero} className="h-11 rounded-full border border-linea px-5 text-[15px] text-tinta transition-colors hover:border-white/30">
              Ver el tablero
            </button>
            <button type="button" onClick={p.alNueva} className="h-11 rounded-full px-5 text-[15px] text-tinta-2 transition-colors hover:text-tinta">
              Nueva charla
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
