"use client";

import Link from "next/link";
import type { EstadoCronista } from "@/core";
import { Flecha, Reel } from "@/design/icons";
import type { Cuenta } from "@/lib/db/cuenta";
import type { ReelVivo } from "@/lib/vivo";
import { estadoSubida, type Subida } from "./BandejaReels";
import { CRISTAL, Descargar, extension, Isotipo, PRINCIPAL, reloj, seg } from "./comun";

type Props = {
  segundos: number;
  temas: { id: string; titulo: string; rica: boolean }[];
  reels: ReelVivo[];
  subidas: Record<string, Subida>;
  cortandoUltimo: boolean;
  /** Con cuenta la charla quedó guardada y lo que sigue es revisarla; sin cuenta queda solo acá. */
  cuenta: Cuenta["estado"];
  guardado: EstadoCronista;
  alNueva: () => void;
  alVerTablero: () => void;
};

const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

/**
 * Cierre: «Tu charla terminó» y UN paso siguiente.
 * Con cuenta: revisar y publicar (/mis-charlas/[id]). Sin cuenta: la charla queda en esta
 * pantalla (reels para descargar) y se invita a crear una cuenta para la próxima.
 */
export function Cierre(p: Props) {
  const g = p.guardado;
  const guardada = Boolean(g.charlaId) && g.fase !== "sin-guardar" && g.fase !== "inactivo";
  const guardando = guardada && (g.pendientes > 0 || p.cortandoUltimo || g.fase === "cerrando");

  let mensaje: string;
  if (guardada) mensaje = guardando ? "Se está guardando en tu cuenta. Enseguida la revisás." : "Quedó guardada en tu cuenta. Revisá las slides, elegí qué reels salen y publicala.";
  else if (g.fase === "sin-guardar") mensaje = `No se pudo guardar en tu cuenta: ${g.error ?? "error desconocido"} La charla quedó solo en esta pantalla: descargá los reels antes de salir.`;
  else mensaje = "Sin cuenta, la charla quedó solo en esta pantalla. Descargá los reels antes de salir.";

  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <header className="relative flex shrink-0 items-center px-3 pb-2 md:px-10" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
        <div className="plano flex h-12 items-center gap-2.5 rounded-full pr-4 pl-3">
          <Isotipo />
          <span className="text-[16px] font-medium tracking-[-0.02em] md:text-[17px]">liveguide</span>
          <span className="dato ml-1 text-tinta-2">Charla terminada</span>
        </div>
        <Link href="/" className={`${CRISTAL} ml-auto h-12 px-4 text-[14px]`}>
          Inicio
        </Link>
      </header>

      <main
        className="relative mx-auto grid w-full max-w-[1240px] flex-1 content-start gap-10 px-4 pt-6 md:px-10 md:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:content-center lg:gap-20"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)" }}
      >
        <section className="min-w-0">
          <h1 className="text-[clamp(40px,5.4vw,76px)] leading-[0.98] font-extralight tracking-[-0.05em] text-balance">Tu charla terminó.</h1>
          <p className="dato mt-5 text-tinta-2">
            {reloj(p.segundos)} de charla · {n(p.temas.length, "slide", "slides")} · {n(p.reels.length, "reel", "reels")}
          </p>
          <p className="mt-6 max-w-[46ch] text-[17px] leading-relaxed text-tinta-2" aria-live="polite">
            {mensaje}
          </p>
          {guardada && g.error && !guardando && <p className="mt-3 max-w-[46ch] text-[14px] leading-snug text-tinta-3">Algo no se guardó: {g.error}</p>}

          <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            {guardada ? (
              guardando ? (
                <button type="button" disabled className={`${PRINCIPAL} boton-g px-7`}>
                  Guardando…
                </button>
              ) : (
                <Link href={`/mis-charlas/${g.charlaId}`} className={`${PRINCIPAL} boton-g px-7`}>
                  Revisar y publicar
                  <Flecha size={18} />
                </Link>
              )
            ) : p.cuenta === "activa" ? null : (
              <Link href="/entrar?siguiente=/vivo" className={`${PRINCIPAL} boton-g px-7`}>
                Crear cuenta para guardar la próxima
              </Link>
            )}
            <button type="button" onClick={p.alNueva} className={`${guardada || p.cuenta !== "activa" ? CRISTAL : PRINCIPAL} boton-g px-7`}>
              Dar otra charla
            </button>
          </div>
        </section>

        <section className="min-w-0 border-t border-linea pt-8 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-14">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-medium">Reels</h2>
            {p.cortandoUltimo && <span className="dato animate-pulse text-tinta-2">Cortando el último…</span>}
          </div>
          {p.reels.length === 0 && !p.cortandoUltimo ? (
            <p className="mt-3 text-[15px] text-tinta-2">La charla fue muy corta para cortar reels.</p>
          ) : (
            <ul className="-mx-4 mt-4 flex gap-3.5 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
              {[...p.reels].reverse().map((r) => (
                <li key={r.id} className="w-[132px] shrink-0">
                  <video src={r.miniatura ? r.url : `${r.url}#t=0.5`} poster={r.miniatura} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-2xl bg-noche-2 object-cover" />
                  <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug">{r.titulo}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="dato text-tinta-2">
                      {seg(r.duracionMs, 0)} · {guardada ? (p.subidas[r.id] === "publicado" ? "guardado" : p.subidas[r.id] === "subiendo" ? "guardando" : "solo acá") : estadoSubida(p.subidas[r.id], true)}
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
                <li className="grid aspect-[9/16] w-[132px] shrink-0 place-items-center rounded-2xl border border-dashed border-white/25 text-tinta-2">
                  <Reel size={22} />
                </li>
              )}
            </ul>
          )}

          <div className="mt-8 flex items-baseline justify-between">
            <h2 className="text-[17px] font-medium">Slides</h2>
            {p.temas.length > 0 && (
              <button type="button" onClick={p.alVerTablero} className="text-[14px] text-tinta-2 underline decoration-white/25 underline-offset-4 hover:text-tinta">
                Ver el tablero
              </button>
            )}
          </div>
          {p.temas.length === 0 ? (
            <p className="mt-3 text-[15px] text-tinta-2">No llegó a armarse ninguna slide.</p>
          ) : (
            <ol className="mt-3 max-h-[230px] divide-y divide-white/10 overflow-y-auto border-y border-white/10">
              {p.temas.map((t, i) => (
                <li key={t.id} className="flex items-center gap-4 py-2.5">
                  <span className="dato w-6 text-tinta-2">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1 truncate text-[15px]">{t.titulo}</span>
                  {t.rica && <span className="dato text-tinta-2">Interactiva</span>}
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
