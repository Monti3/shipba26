"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  alternarReel,
  chequearPublicacion,
  linkPublico,
  revisionDe,
  tituloDe,
  type CharlaCompleta,
  type EstadoReelGuardado,
  type ReelGuardado,
} from "@/core";
import { Compartir, Copiar, Generado } from "@/design/icons";
import { Atras } from "@/components/estudio/comun";
import { BarraCuenta, COLUMNA, ConCuenta, cuantos, duracion, EstadoDeCharla, fecha, repositorio } from "./comun";
import { useFuentesDeSlide, VistaSlideGuardada } from "./SlideGuardada";
import { Visor } from "./Visor";

type Carga = { fase: "cargando" } | { fase: "lista"; datos: CharlaCompleta } | { fase: "no-existe" } | { fase: "error"; error: string };

/**
 * Revisar y publicar una charla propia: mirar las slides, elegir qué reels salen y publicar.
 * Tres pasos en una sola pantalla; la acción principal («Publicar charla») siempre a la vista.
 */
export function Revision() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return (
    <div className="min-h-dvh bg-noche text-tinta">
      <BarraCuenta />
      <ConCuenta volverA={`/mis-charlas/${id}`}>{() => <Charla id={id} />}</ConCuenta>
    </div>
  );
}

function Charla({ id }: { id: string }) {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"publicar" | "despublicar" | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);
  const [copiado, setCopiado] = useState(false);
  const fuentes = useFuentesDeSlide();

  const leer = useCallback(() => {
    let vigente = true;
    repositorio
      .leer(id)
      .then((datos) => vigente && setCarga(datos ? { fase: "lista", datos } : { fase: "no-existe" }))
      .catch((e: Error) => vigente && setCarga({ fase: "error", error: e.message }));
    return () => {
      vigente = false;
    };
  }, [id]);
  useEffect(() => leer(), [leer]);

  const datos = carga.fase === "lista" ? carga.datos : null;
  // Recién terminada, el último reel puede estar subiendo todavía: se vuelve a mirar un par de veces.
  const estadoCharla = datos?.charla.estado;
  const terminoEn = datos?.charla.terminoEn ?? null;
  useEffect(() => {
    const hasta = estadoCharla === "en_vivo" ? Infinity : terminoEn ? Date.parse(terminoEn) + 90_000 : 0;
    if (!estadoCharla || Date.now() > hasta) return;
    const t = setInterval(() => {
      if (Date.now() > hasta) return clearInterval(t);
      repositorio
        .leer(id)
        .then((nuevo) => {
          // Solo se suma lo nuevo: no se pisa lo que el speaker está tocando.
          if (!nuevo) return;
          setCarga((c) => {
            if (c.fase !== "lista") return c;
            const reels = [...c.datos.reels, ...nuevo.reels.filter((r) => !c.datos.reels.some((x) => x.id === r.id))];
            const slides = nuevo.slides.length >= c.datos.slides.length ? nuevo.slides : c.datos.slides;
            const charla = c.datos.charla.estado === "en_vivo" ? nuevo.charla : c.datos.charla;
            return { fase: "lista", datos: { charla, slides, reels } };
          });
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [estadoCharla, terminoEn, id]);

  /** Cambia lo que se ve ya mismo y, si guardar falla, vuelve atrás y avisa. */
  const aplicar = async (cambio: (d: CharlaCompleta) => CharlaCompleta, guardar: () => Promise<unknown>) => {
    if (carga.fase !== "lista") return;
    const previo = carga.datos;
    setAviso(null);
    setCarga({ fase: "lista", datos: cambio(previo) });
    try {
      await guardar();
    } catch (e) {
      setCarga({ fase: "lista", datos: previo });
      setAviso((e as Error).message);
    }
  };

  if (carga.fase === "cargando")
    return (
      <main className={`${COLUMNA} pt-10 md:pt-14`} aria-busy="true" aria-label="Cargando la charla">
        <div className="h-3 w-40 animate-pulse rounded-full bg-white/6" />
        <div className="mt-6 h-12 w-[min(80%,560px)] animate-pulse rounded-2xl bg-white/8" />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-video animate-pulse rounded-[18px] bg-white/5" />
          ))}
        </div>
      </main>
    );

  if (carga.fase === "no-existe" || carga.fase === "error")
    return (
      <main className={`${COLUMNA} py-20`}>
        <div className="max-w-[520px]">
          <h1 className="text-[clamp(32px,5vw,48px)] leading-[1.02] font-extralight tracking-[-0.045em]">
            {carga.fase === "no-existe" ? "No encontramos esa charla." : "No pudimos abrir la charla."}
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">
            {carga.fase === "no-existe" ? "Puede ser de otra cuenta, o que se haya borrado." : carga.error}
          </p>
          <div className="mt-8 flex flex-wrap gap-2.5">
            {carga.fase === "error" && (
              <button type="button" onClick={() => (setCarga({ fase: "cargando" }), leer())} className="boton-primario h-12 px-6 text-[16px]">
                Reintentar
              </button>
            )}
            <Link href="/mis-charlas" className="boton h-12 px-6 text-[16px]">
              Mis charlas
            </Link>
          </div>
        </div>
      </main>
    );

  const { charla, slides, reels } = carga.datos;
  const rev = revisionDe(reels);
  const publicada = charla.estado === "publicada";
  const chequeo = chequearPublicacion(carga.datos);
  const url = typeof window !== "undefined" ? linkPublico(window.location.origin, charla.codigo) : "";
  const salen = publicada ? rev.publicados : rev.aprobados;

  const marcar = (reel: ReelGuardado, accion: "aprobar" | "descartar") => {
    const estado = alternarReel(reel.estado, accion, charla.estado);
    void aplicar(
      (d) => ({ ...d, reels: d.reels.map((r) => (r.id === reel.id ? { ...r, estado } : r)) }),
      () => repositorio.marcarReel(reel.id, estado),
    );
  };

  const aprobarTodos = () => {
    const pendientes = reels.filter((r) => r.estado === "borrador");
    const estado: EstadoReelGuardado = alternarReel("borrador", "aprobar", charla.estado);
    void aplicar(
      (d) => ({ ...d, reels: d.reels.map((r) => (r.estado === "borrador" ? { ...r, estado } : r)) }),
      () => Promise.all(pendientes.map((r) => repositorio.marcarReel(r.id, estado))),
    );
  };

  const renombrar = (titulo: string) => {
    const limpio = titulo.replace(/\s+/g, " ").trim().slice(0, 140);
    if (!limpio || limpio === (charla.titulo ?? "")) return;
    void aplicar(
      (d) => ({ ...d, charla: { ...d.charla, titulo: limpio } }),
      () => repositorio.renombrar(charla.id, limpio),
    );
  };

  const publicar = async (accion: "publicar" | "despublicar") => {
    if (ocupado) return;
    setOcupado(accion);
    setAviso(null);
    try {
      await repositorio[accion](charla.id);
      // Se relee: publicar mueve la charla y sus reels de una (en la base).
      const fresca = await repositorio.leer(charla.id);
      if (fresca) setCarga({ fase: "lista", datos: fresca });
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {}
  };
  const compartir = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: tituloDe(charla), url });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    void copiar();
  };

  const botonPublicar = (clase: string) =>
    publicada && !chequeo.puede ? null : (
      <button type="button" onClick={() => void publicar("publicar")} disabled={!chequeo.puede || ocupado !== null} className={`boton-primario ${clase}`}>
        {ocupado === "publicar" ? "Publicando…" : publicada ? `Publicar ${cuantos(rev.aprobados, "reel más", "reels más")}` : "Publicar charla"}
      </button>
    );

  return (
    <>
      <main className={`${COLUMNA} pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+120px)] md:pt-10 lg:pb-24`}>
        <Link href="/mis-charlas" className="inline-flex h-9 items-center gap-2 text-[14px] text-tinta-2 transition-colors hover:text-tinta">
          <Atras size={16} />
          Mis charlas
        </Link>

        <div className="mt-5 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {/* ---- Cabecera: estado, título editable y datos ---- */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <EstadoDeCharla estado={charla.estado} />
              <p className="dato flex flex-wrap gap-x-3 text-tinta-3">
                <span>{fecha(charla.empezoEn ?? charla.creadoEn)}</span>
                {charla.duracionS != null && <span>{duracion(charla.duracionS)}</span>}
                <span>Sala {charla.codigo}</span>
              </p>
            </div>
            <label className="mt-4 block">
              <span className="sr-only">Título de la charla</span>
              <textarea
                key={charla.titulo ?? ""}
                defaultValue={charla.titulo ?? ""}
                placeholder="Ponele un título a tu charla"
                rows={1}
                maxLength={140}
                onBlur={(e) => renombrar(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                className="field-sizing-content -mx-3 block w-[calc(100%+1.5rem)] resize-none rounded-2xl border border-transparent bg-transparent px-3 py-1.5 text-[clamp(32px,4.6vw,58px)] leading-[1.04] font-extralight tracking-[-0.045em] text-tinta outline-none transition-colors placeholder:text-tinta-3 hover:border-linea focus:border-linea-2 focus:bg-white/[0.03]"
              />
            </label>
            <p className="mt-1.5 text-[13px] text-tinta-3">Tocá el título para cambiarlo.</p>

            {/* ---- 1 · Slides ---- */}
            <section aria-labelledby="t-slides" className="mt-12 md:mt-14">
              <Encabezado n="1" id="t-slides" titulo="Slides" detalle={slides.length ? cuantos(slides.length, "slide", "slides") : undefined} />
              {slides.length === 0 ? (
                <p className="mt-5 text-[16px] text-tinta-2">La charla no llegó a armar ninguna slide.</p>
              ) : (
                <ol className="mt-5 grid gap-x-4 gap-y-6 sm:grid-cols-2 2xl:grid-cols-3">
                  {slides.map((s, i) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setAbierta(i)}
                        aria-label={`Abrir la slide ${i + 1}: ${s.titulo ?? ""}`}
                        className="group relative block w-full overflow-hidden rounded-[18px] border border-linea text-left transition-colors hover:border-linea-2"
                      >
                        <VistaSlideGuardada slide={s} paleta={charla.paleta} capa="base" fuentes={fuentes} />
                        {s.htmlRica && (
                          <span className="glass-oscuro dato absolute right-2.5 bottom-2.5 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-tinta">
                            <Generado size={13} />
                            Interactiva
                          </span>
                        )}
                      </button>
                      <div className="mt-2.5 flex items-baseline gap-3">
                        <span className="dato shrink-0 text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                        <p className="min-w-0 flex-1 truncate text-[15px] text-tinta">{s.titulo}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* ---- 2 · Reels ---- */}
            <section aria-labelledby="t-reels" className="mt-14 md:mt-16">
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <Encabezado
                  n="2"
                  id="t-reels"
                  titulo="Reels"
                  detalle={
                    rev.total
                      ? [publicada ? cuantos(rev.publicados, "publicado", "publicados") : cuantos(rev.aprobados, "aprobado", "aprobados"), rev.sinRevisar ? `${rev.sinRevisar} sin revisar` : null]
                          .filter(Boolean)
                          .join(" · ")
                      : undefined
                  }
                />
                {rev.sinRevisar > 1 && (
                  <button type="button" onClick={aprobarTodos} className="boton boton-ch">
                    Aprobar los {rev.sinRevisar} sin revisar
                  </button>
                )}
              </div>
              {rev.total === 0 ? (
                <p className="mt-5 text-[16px] text-tinta-2">
                  No hay reels. Si la charla acaba de terminar, el último aparece solo en unos segundos.
                </p>
              ) : (
                <>
                  <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-tinta-2">
                    {publicada ? "Aprobar un reel lo publica en el acto; descartarlo lo saca." : "Mirá cada uno y elegí. Solo los aprobados salen al público cuando publiques."}
                  </p>
                  <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 xl:grid-cols-4">
                    {reels.map((r) => (
                      <TarjetaReel key={r.id} reel={r} alMarcar={(a) => marcar(r, a)} />
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>

          {/* ---- 3 · Publicar (escritorio: columna fija a la derecha) ---- */}
          <aside aria-labelledby="t-publicar" className="lg:sticky lg:top-24 lg:self-start">
            <div className="plano rounded-[28px] p-6">
              <Encabezado n="3" id="t-publicar" titulo={publicada ? "Publicada" : "Publicar"} />
              {publicada ? (
                <>
                  <p className="mt-4 text-[15px] leading-relaxed text-tinta-2">
                    Cualquiera con el link ve la charla: {cuantos(slides.length, "slide", "slides")} y {cuantos(rev.publicados, "reel", "reels")}.
                  </p>
                  <p className="mt-5 truncate rounded-xl border border-linea px-3.5 py-3 font-mono text-[13px] text-tinta" data-testid="link-publico">
                    {url.replace(/^https?:\/\//, "")}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void copiar()} className="boton gap-2">
                      <Copiar size={16} />
                      {copiado ? "Copiado" : "Copiar link"}
                    </button>
                    <button type="button" onClick={() => void compartir()} className="boton gap-2">
                      <Compartir size={16} />
                      Compartir
                    </button>
                  </div>
                  {botonPublicar("mt-3 h-12 w-full max-lg:hidden")}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-linea pt-3">
                    <a href={url} target="_blank" rel="noreferrer" className="boton-fantasma boton-ch -ml-3">
                      Ver como el público
                    </a>
                    <button type="button" onClick={() => void publicar("despublicar")} disabled={ocupado !== null} className="boton-fantasma boton-ch -mr-3">
                      {ocupado === "despublicar" ? "Despublicando…" : "Despublicar"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <dl className="mt-4 divide-y divide-white/10 border-y border-white/10 text-[15px]">
                    <div className="flex items-baseline justify-between py-2.5">
                      <dt className="text-tinta-2">Slides</dt>
                      <dd>{slides.length}</dd>
                    </div>
                    <div className="flex items-baseline justify-between py-2.5">
                      <dt className="text-tinta-2">Reels aprobados</dt>
                      <dd>
                        {salen} <span className="text-tinta-3">de {rev.total}</span>
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-4 min-h-[2.8em] text-[14px] leading-snug text-tinta-2">
                    {chequeo.motivo ?? "Al publicar, cualquiera con el link ve las slides y los reels aprobados. Lo descartado y lo no revisado no sale."}
                  </p>
                  {botonPublicar("boton-g mt-4 w-full max-lg:hidden")}
                </>
              )}
              <p role="alert" className={`mt-3 text-[14px] leading-snug text-tinta ${aviso ? "" : "hidden"}`}>
                {aviso}
              </p>
            </div>
          </aside>
        </div>
      </main>

      {/* Celular y tablet: la acción principal queda al pulgar. */}
      {!(publicada && !chequeo.puede) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-noche px-4 pt-3 lg:hidden" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)" }}>
          <div className="mx-auto flex max-w-[640px] items-center gap-4">
            <p className="dato min-w-0 flex-1 text-tinta-2">
              {cuantos(slides.length, "slide", "slides")} · {cuantos(salen, "reel", "reels")}
            </p>
            {botonPublicar("h-12 px-6 text-[16px]")}
          </div>
        </div>
      )}

      {abierta !== null && <Visor slides={slides} indice={abierta} paleta={charla.paleta} fuentes={fuentes} alCambiar={setAbierta} alCerrar={() => setAbierta(null)} />}
    </>
  );
}

function Encabezado({ n, id, titulo, detalle }: { n: string; id: string; titulo: string; detalle?: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="dato text-tinta-3">{n}</span>
      <h2 id={id} className="text-[22px] leading-none font-light tracking-[-0.03em] md:text-[26px]">
        {titulo}
      </h2>
      {detalle && <span className="dato text-tinta-2">{detalle}</span>}
    </div>
  );
}

const ROTULO: Record<EstadoReelGuardado, string> = { borrador: "Sin revisar", aprobado: "Aprobado", publicado: "Publicado", descartado: "Descartado" };

function TarjetaReel({ reel, alMarcar }: { reel: ReelGuardado; alMarcar: (accion: "aprobar" | "descartar") => void }) {
  const dentro = reel.estado === "aprobado" || reel.estado === "publicado";
  const fuera = reel.estado === "descartado";
  const titulo = reel.titulo ?? "Reel";
  return (
    <li className="flex min-w-0 flex-col" data-estado={reel.estado}>
      <div className={`relative overflow-hidden rounded-[18px] border bg-noche-2 transition-[opacity,border-color] ${dentro ? "border-tinta" : "border-linea"} ${fuera ? "opacity-40" : ""}`}>
        {reel.videoUrl ? (
          <video src={reel.videoUrl} poster={reel.miniaturaUrl ?? undefined} controls playsInline preload={reel.miniaturaUrl ? "none" : "metadata"} aria-label={titulo} className="aspect-[9/16] w-full object-cover" />
        ) : (
          <p className="grid aspect-[9/16] place-items-center px-4 text-center text-[14px] text-tinta-3">El video no se llegó a subir.</p>
        )}
        <span className="glass-oscuro dato pointer-events-none absolute top-2.5 left-2.5 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-tinta">
          {dentro && <span className="hecho size-3.5" data-ok />}
          {ROTULO[reel.estado]}
        </span>
      </div>
      <p className={`mt-3 line-clamp-2 min-h-[2.6em] text-[15px] leading-snug ${fuera ? "text-tinta-3" : "text-tinta"}`}>{titulo}</p>
      <p className="dato mt-1 text-tinta-3">{duracion(reel.duracionS)}</p>
      <div className="mt-3 flex gap-1.5">
        <button type="button" aria-pressed={dentro} onClick={() => alMarcar("aprobar")} aria-label={`${dentro ? "Quitar la aprobación de" : "Aprobar"} «${titulo}»`} className="boton boton-ch flex-1 px-0">
          {dentro ? "Aprobado" : "Aprobar"}
        </button>
        <button type="button" onClick={() => alMarcar("descartar")} aria-label={`${fuera ? "Recuperar" : "Descartar"} «${titulo}»`} className="boton-fantasma boton-ch flex-1 px-0">
          {fuera ? "Recuperar" : "Descartar"}
        </button>
      </div>
    </li>
  );
}
