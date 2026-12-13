"use client";

import { useParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Marca } from "@/components/home/Marca";
import { EnVivo, Reel } from "@/design/icons";
import { MePerdi } from "./MePerdi";
import { documentoSlide, htmlBase, precargarFuente } from "@/lib/documento";
import type { Slide } from "@/lib/lienzo";
import {
  canalDe,
  publicoDisponible,
  supabase,
  type EstadoCharla,
  type Instantanea,
  type LienzoPublico,
  type ReelPublico,
  type SlidePublica,
  type Subtitulo,
} from "@/lib/publico";

type Conexion = "conectando" | "esperando" | "conectado" | "error";

/** Slide aislada (igual que en el tablero) escalada al ancho disponible. */
const MarcoSlide = memo(function MarcoSlide({ slide, paleta, fuente }: { slide: SlidePublica; paleta: LienzoPublico["paleta"]; fuente: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.28);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setEscala(e.contentRect.width / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rica = slide.rica.estado === "lista" && slide.rica.html;
  const doc = useMemo(
    () =>
      rica
        ? documentoSlide(slide.rica.html!, paleta, `${slide.id}:rica:${slide.rica.version}`)
        : documentoSlide(htmlBase(slide as unknown as Slide), paleta, `${slide.id}:base:${slide.versionBase}`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide.id, slide.versionBase, slide.rica.version, rica, paleta, fuente],
  );
  return (
    <div ref={caja} className="relative aspect-video w-full overflow-hidden rounded-2xl bg-noche-2 ring-1 ring-linea">
      <iframe
        key={`${slide.id}-${rica ? "r" : "b"}-${rica ? slide.rica.version : slide.versionBase}`}
        title={slide.titulo}
        srcDoc={doc}
        sandbox="allow-scripts"
        className="absolute top-0 left-0 border-0"
        style={{ width: 1280, height: 720, transform: `scale(${escala})`, transformOrigin: "top left" }}
      />
    </div>
  );
});

function ReelPantalla({ reel }: { reel: ReelPublico }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.6 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <li className="relative h-full w-full shrink-0 snap-start snap-always">
      <video ref={video} src={reel.url} muted loop playsInline className="absolute inset-0 h-full w-full bg-black object-cover" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,rgb(5_6_10/0.9)_100%)]" />
      <div className="absolute inset-x-5 bottom-28">
        <p className="text-[24px] leading-tight font-medium tracking-[-0.02em]">{reel.titulo}</p>
        {reel.texto && <p className="mt-2 line-clamp-3 text-[15px] text-tinta/80">{reel.texto}</p>}
        <p className="dato mt-3 text-tinta-3">{Math.round(reel.duracionMs / 1000)} s · cortado en vivo</p>
      </div>
    </li>
  );
}

export function VistaPublico() {
  const params = useParams<{ codigo: string }>();
  const codigo = (params?.codigo ?? "").toUpperCase();
  const [conexion, setConexion] = useState<Conexion>("conectando");
  const [estado, setEstado] = useState<EstadoCharla>({ vivo: false, inicio: null });
  const [lienzo, setLienzo] = useState<LienzoPublico | null>(null);
  const [reels, setReels] = useState<ReelPublico[]>([]);
  const [sub, setSub] = useState<Subtitulo>({ parcial: "", final: "" });
  const [pestana, setPestana] = useState<"vivo" | "reels">("vivo");
  const [elegida, setElegida] = useState<string | null>(null);
  const [fuente, setFuente] = useState(false);
  const [mePerdi, setMePerdi] = useState(false);

  useEffect(() => {
    precargarFuente().then(() => setFuente(true));
  }, []);

  useEffect(() => {
    const sb = supabase();
    if (!sb || !codigo) return;
    const canal = sb.channel(canalDe(codigo), { config: { broadcast: { self: false } } });
    canal
      .on("broadcast", { event: "instantanea" }, ({ payload }) => {
        const f = payload as Instantanea;
        setEstado(f.estado);
        setLienzo(f.lienzo);
        setReels(f.reels ?? []);
        setSub(f.sub ?? { parcial: "", final: "" });
        setConexion("conectado");
      })
      .on("broadcast", { event: "estado" }, ({ payload }) => {
        setEstado(payload as EstadoCharla);
        setConexion("conectado");
      })
      .on("broadcast", { event: "lienzo" }, ({ payload }) => {
        setLienzo(payload as LienzoPublico);
        setConexion("conectado");
      })
      .on("broadcast", { event: "sub" }, ({ payload }) => setSub(payload as Subtitulo))
      .on("broadcast", { event: "reel" }, ({ payload }) => {
        const r = payload as ReelPublico;
        setReels((rs) => [r, ...rs.filter((x) => x.id !== r.id)]);
      });
    let espera: ReturnType<typeof setTimeout>;
    canal.subscribe((s) => {
      if (s === "SUBSCRIBED") {
        void canal.send({ type: "broadcast", event: "hola", payload: {} });
        // Si nadie contesta, la charla todavía no empezó (o ya terminó).
        espera = setTimeout(() => setConexion((c) => (c === "conectado" ? c : "esperando")), 2500);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setConexion("error");
    });
    return () => {
      clearTimeout(espera);
      void sb.removeChannel(canal);
    };
  }, [codigo]);

  const idVista = elegida ?? lienzo?.actual ?? lienzo?.orden[lienzo.orden.length - 1] ?? null;
  const slide = idVista && lienzo ? lienzo.slides[idVista] : null;
  const siguiendo = !elegida || elegida === lienzo?.actual;
  // El estudio corta cada reel con el título de su slide: de ahí sale la idea en una frase.
  const momentos = useMemo(() => {
    const slides = Object.values(lienzo?.slides ?? {});
    return reels.map((r) => ({ ...r, idea: slides.find((s) => s.titulo === r.titulo)?.idea }));
  }, [reels, lienzo]);
  const cerrarMePerdi = useCallback(() => setMePerdi(false), []);

  if (!publicoDisponible) {
    return (
      <Aviso titulo="Esta charla todavía no se puede ver desde el celular." texto="Falta conectar el servicio en vivo (claves de Supabase). Pedile al equipo que lo active." />
    );
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-noche">
      {pestana === "vivo" ? (
        <main className="flex flex-1 flex-col overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),16px)] pb-48">
          <header className="flex items-center justify-between">
            <Marca />
            <span className="dato flex items-center gap-2 text-tinta">
              {estado.vivo ? (
                <>
                  <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
                  En vivo
                </>
              ) : (
                <span className="text-tinta-3">{conexion === "conectado" ? "Terminó" : "Sin señal"}</span>
              )}
              <span className="text-tinta-3">· {codigo}</span>
            </span>
          </header>

          {conexion === "conectando" && <p className="mt-16 text-center text-tinta-2">Conectando con la charla…</p>}
          {conexion === "error" && <p className="mt-16 text-center text-tinta-2">No pudimos conectarnos. Revisá tu conexión y volvé a abrir el link.</p>}
          {conexion === "esperando" && (
            <div className="mt-20 text-center">
              <p className="text-[28px] leading-tight font-extralight tracking-[-0.03em]">La charla {codigo} todavía no empezó.</p>
              <p className="mt-3 text-tinta-2">Dejá esta pantalla abierta: aparece sola cuando arranque.</p>
            </div>
          )}

          {conexion === "conectado" && (
            <>
              <div className="mt-6">
                {slide ? (
                  <MarcoSlide slide={slide} paleta={lienzo!.paleta} fuente={fuente} />
                ) : (
                  <div className="grid aspect-video place-items-center rounded-2xl border border-dashed border-linea px-6 text-center text-tinta-2">
                    El tablero se arma cuando el speaker empieza a hablar.
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="dato truncate text-tinta-3">{slide ? `${slide.tema} · ${slide.tipo}` : "Tablero"}</p>
                  {!siguiendo && (
                    <button type="button" onClick={() => setElegida(null)} className="dato shrink-0 rounded-full bg-lima px-3 py-1.5 text-noche">
                      Volver al vivo
                    </button>
                  )}
                </div>
              </div>

              <p className="mt-6 text-[22px] leading-snug font-light" aria-live="polite">
                <span className="text-tinta-2">{sub.final} </span>
                <span className="text-tinta underline decoration-lima decoration-2 underline-offset-[6px]">{sub.parcial}</span>
              </p>

              {lienzo && lienzo.orden.length > 1 && (
                <section className="mt-8">
                  <p className="dato text-tinta-3">Lo que va de la charla</p>
                  <ol className="mt-3 flex flex-col divide-y divide-linea border-y border-linea">
                    {lienzo.orden.map((id, i) => {
                      const s = lienzo.slides[id];
                      if (!s) return null;
                      const activa = id === idVista;
                      return (
                        <li key={id}>
                          <button type="button" onClick={() => setElegida(id === lienzo.actual ? null : id)} className="flex w-full items-baseline gap-3 py-3 text-left">
                            <span className="dato w-6 shrink-0 text-tinta-3">{String(i + 1).padStart(2, "0")}</span>
                            <span className={`flex-1 text-[16px] ${activa ? "text-tinta" : "text-tinta-2"}`}>{s.titulo}</span>
                            {id === lienzo.actual && <span className="size-1.5 shrink-0 rounded-full bg-vivo" />}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}
            </>
          )}
        </main>
      ) : (
        <main className="flex-1 overflow-hidden">
          {reels.length === 0 ? (
            <Aviso titulo="Todavía no hay reels." texto="Cada vez que el speaker cierra una idea, sale un reel acá." />
          ) : (
            <ul className="h-full snap-y snap-mandatory overflow-y-auto">
              {reels.map((r) => (
                <ReelPantalla key={r.id} reel={r} />
              ))}
            </ul>
          )}
        </main>
      )}

      <nav aria-label="Secciones" className="absolute inset-x-0 bottom-0 z-10 px-4 pb-[max(env(safe-area-inset-bottom),12px)]">
        {pestana === "vivo" && conexion === "conectado" && reels.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setElegida(null);
              setMePerdi(true);
            }}
            className="mb-3 h-14 w-full rounded-full bg-lima text-[17px] font-medium text-noche"
          >
            Me perdí
          </button>
        )}
        <div className="glass-oscuro flex h-16 items-center justify-around rounded-full px-2">
          <button
            type="button"
            onClick={() => setPestana("vivo")}
            aria-current={pestana === "vivo" ? "page" : undefined}
            className="flex min-w-20 flex-col items-center gap-1 text-[11px] text-tinta-3 aria-[current=page]:text-tinta"
          >
            <EnVivo size={22} />
            En vivo
          </button>
          <button
            type="button"
            onClick={() => setPestana("reels")}
            aria-current={pestana === "reels" ? "page" : undefined}
            className="relative flex min-w-20 flex-col items-center gap-1 text-[11px] text-tinta-3 aria-[current=page]:text-tinta"
          >
            <Reel size={22} />
            Reels{reels.length ? ` · ${reels.length}` : ""}
          </button>
        </div>
      </nav>

      {mePerdi && <MePerdi momentos={momentos} sub={sub} alCerrar={cerrarMePerdi} />}
    </div>
  );
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="grid h-full min-h-dvh place-items-center bg-noche px-6 text-center">
      <div>
        <p className="text-[28px] leading-tight font-extralight tracking-[-0.03em]">{titulo}</p>
        <p className="mt-3 text-tinta-2">{texto}</p>
      </div>
    </div>
  );
}
