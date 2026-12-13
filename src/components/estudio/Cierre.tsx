"use client";

import Link from "next/link";
import { useState } from "react";
import { Aura } from "@/design/aura/Aura";
import { Compartir, Reel } from "@/design/icons";
import type { ReelVivo } from "@/lib/vivo";
import { estadoSubida, type Subida } from "./BandejaReels";
import { CRISTAL, Descargar, extension, Isotipo, PRINCIPAL, reloj, seg } from "./comun";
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

/** Cierre de la charla: qué quedó (duración, ideas, reels) y una acción: compartirla. */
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

  /** En el celular abre la hoja de compartir del sistema; si no existe, copia el link. */
  const compartir = async () => {
    if (!url) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Mi charla en LiveGuide", url });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    void copiar();
  };

  const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;
  const conLink = p.publicoActivo && Boolean(url);

  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <Aura className="absolute inset-0" depth={0.92} speed={0.6} seed={5.1} />
      <div aria-hidden className="absolute inset-0 bg-noche/50" />

      <header className="relative flex shrink-0 items-center px-3 pb-2 md:px-10" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
        <div className="glass-oscuro flex h-12 items-center gap-2.5 rounded-full pr-4 pl-3">
          <Isotipo />
          <span className="text-[16px] font-medium tracking-[-0.02em] md:text-[17px]">liveguide</span>
          <span className="dato ml-1 text-tinta-2">Charla terminada</span>
        </div>
        <Link href="/" className={`${CRISTAL} ml-auto h-12 px-4 text-[14px]`}>
          Inicio
        </Link>
      </header>

      <main
        className="relative mx-auto grid w-full max-w-[1320px] flex-1 content-start gap-6 px-4 pt-4 md:content-center md:gap-10 md:px-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(360px,1fr)] lg:gap-14"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)" }}
      >
        <section className="min-w-0">
          <h1 className="text-[34px] leading-[1.02] font-extralight tracking-[-0.04em] text-balance md:text-[clamp(38px,3.8vw,56px)] md:leading-[0.98]">
            {conLink ? "Listo. Tu charla ya se puede ver y compartir." : "Listo. La charla quedó en esta pantalla."}
          </h1>
          <p className="dato mt-4 text-tinta">
            {reloj(p.segundos)} de charla · {n(p.temas.length, "slide", "slides")} · {n(p.reels.length, "reel", "reels")}
          </p>

          {/* Celular: la acción principal va apenas termina el título. */}
          {conLink && (
            <button type="button" onClick={compartir} className={`${PRINCIPAL} mt-6 h-14 w-full text-[17px] md:hidden`}>
              <Compartir size={20} />
              {copiado ? "Link copiado" : "Compartir la charla"}
            </button>
          )}

          <div className="mt-8 flex items-baseline justify-between md:mt-10">
            <h2 className="text-[17px] font-medium">Reels</h2>
            {p.cortandoUltimo && <span className="dato animate-pulse text-tinta-2">Cortando el último…</span>}
          </div>
          {p.reels.length === 0 && !p.cortandoUltimo ? (
            <p className="mt-3 text-[15px] text-tinta-2">La charla fue muy corta para cortar reels.</p>
          ) : (
            <ul className="-mx-4 mt-4 flex gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
              {[...p.reels].reverse().map((r) => (
                <li key={r.id} className="w-[150px] shrink-0">
                  <video src={`${r.url}#t=0.5`} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-2xl bg-noche-2 object-cover" />
                  <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug">{r.titulo}</p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="dato text-tinta-2">
                      {seg(r.duracionMs, 0)} · {estadoSubida(p.subidas[r.id], p.publicoActivo)}
                    </span>
                    <a
                      href={r.url}
                      download={`${r.id}.${extension(r.tipo)}`}
                      aria-label={`Descargar «${r.titulo}»`}
                      className="grid size-10 place-items-center rounded-full text-tinta transition-colors hover:bg-white/10"
                    >
                      <Descargar size={17} />
                    </a>
                  </div>
                </li>
              ))}
              {p.cortandoUltimo && (
                <li className="grid aspect-[9/16] w-[150px] shrink-0 place-items-center rounded-2xl border border-dashed border-white/25 text-tinta-2">
                  <Reel size={22} />
                </li>
              )}
            </ul>
          )}
        </section>

        <section className="glass-oscuro flex min-w-0 flex-col gap-7 rounded-[28px] p-5 md:rounded-[32px] md:p-8">
          <div>
            <h2 className="text-[17px] font-medium">Link público</h2>
            {conLink && url ? (
              <div className="mt-4 flex items-center gap-5">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR del link público" className="size-[104px] shrink-0 rounded-xl" />
                ) : (
                  <span className="size-[104px] shrink-0 rounded-xl bg-white/5" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-mono text-[14px] text-tinta md:text-[15px]">{url.replace(/^https?:\/\//, "")}</p>
                  {/* En escritorio la acción principal vive acá; en celular ya está arriba. */}
                  <button type="button" onClick={copiar} className={`${PRINCIPAL} mt-3 hidden h-11 px-5 text-[15px] md:flex`}>
                    {copiado ? "Copiado" : "Copiar link"}
                  </button>
                  <button type="button" onClick={copiar} className="mt-3 h-11 rounded-full bg-white/10 px-5 text-[15px] text-tinta active:bg-white/20 md:hidden">
                    {copiado ? "Copiado" : "Copiar link"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-[15px] text-tinta-2">Público desactivado: la charla quedó solo en esta pantalla. Descargá los reels.</p>
            )}
          </div>

          <div className="min-h-0">
            <h2 className="text-[17px] font-medium">Lo que se armó</h2>
            {p.temas.length === 0 ? (
              <p className="mt-3 text-[15px] text-tinta-2">No llegó a armarse ninguna slide.</p>
            ) : (
              <ol className="mt-3 max-h-[260px] divide-y divide-white/10 overflow-y-auto border-y border-white/10">
                {p.temas.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-4 py-2.5">
                    <span className="dato w-6 text-tinta-2">{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1 truncate text-[15px]">{t.titulo}</span>
                    {t.rica && <span className="dato text-tinta-2">Interactiva</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={p.alNueva} className={`h-12 flex-1 rounded-full px-5 text-[15px] md:flex-none ${conLink ? "bg-white/10 text-tinta hover:bg-white/15" : PRINCIPAL}`}>
              Nueva charla
            </button>
            <button type="button" onClick={p.alVerTablero} className="h-12 flex-1 rounded-full border border-white/15 px-5 text-[15px] text-tinta transition-colors hover:border-white/35 md:flex-none">
              Ver las slides
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
