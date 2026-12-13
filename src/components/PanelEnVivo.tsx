"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Microfono, Reel } from "@/design/icons";
import type { Director } from "@/lib/director";
import { Grabador, reconocimientoDisponible, Subtitulador, type ReelVivo } from "@/lib/vivo";

type Props = {
  director: Director;
  /** Registra qué hacer cuando el motor cierra una idea (lectura «nueva»): cortar un reel. */
  registrarCorte: (fn: ((tituloAnterior: string) => void) | null) => void;
  alIniciar: () => void;
  alCambiarVivo: (vivo: boolean) => void;
  alHerramientas: () => void;
  latenciaMs: number | null;
  slides: number;
  log: (texto: string, tipo?: "info" | "error") => void;
};

type Dispositivo = { id: string; nombre: string };

const reloj = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/**
 * Estudio en vivo. Dos estados:
 * - Preparación: cámara grande, elección de dispositivos, nivel del micrófono e inicio.
 * - En vivo: el tablero del motor manda; barra superior mínima, columna derecha
 *   con la cámara y los reels, subtítulos grandes abajo.
 */
export function PanelEnVivo(p: Props) {
  const { director, registrarCorte, alIniciar, alCambiarVivo, log } = p;
  const vistaPrevia = useRef<HTMLVideoElement>(null);
  const vistaVivo = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const sub = useRef<Subtitulador | null>(null);
  const grab = useRef<Grabador | null>(null);
  const inicio = useRef(0);
  const analizador = useRef<{ ctx: AudioContext; raf: number } | null>(null);

  const [camaras, setCamaras] = useState<Dispositivo[]>([]);
  const [mics, setMics] = useState<Dispositivo[]>([]);
  const [camara, setCamara] = useState("");
  const [mic, setMic] = useState("");
  const [conectada, setConectada] = useState(false);
  const [nivel, setNivel] = useState(0);
  const [enVivo, setEnVivo] = useState(false);
  const [parcial, setParcial] = useState("");
  const [ultimaFrase, setUltimaFrase] = useState("");
  const [reels, setReels] = useState<ReelVivo[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [sinVoz] = useState(() => typeof window !== "undefined" && !reconocimientoDisponible());

  const medir = useCallback((s: MediaStream) => {
    if (analizador.current) {
      cancelAnimationFrame(analizador.current.raf);
      void analizador.current.ctx.close();
    }
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(s).connect(an);
    const datos = new Uint8Array(an.fftSize);
    const estado = { ctx, raf: 0 };
    const ciclo = () => {
      an.getByteTimeDomainData(datos);
      let pico = 0;
      for (const v of datos) pico = Math.max(pico, Math.abs(v - 128));
      setNivel(Math.min(1, pico / 64));
      estado.raf = requestAnimationFrame(ciclo);
    };
    estado.raf = requestAnimationFrame(ciclo);
    analizador.current = estado;
  }, []);

  const conectar = useCallback(
    async (cam = camara, m = mic) => {
      try {
        stream.current?.getTracks().forEach((t) => t.stop());
        const s = await navigator.mediaDevices.getUserMedia({
          video: cam ? { deviceId: { exact: cam }, width: 1280, height: 720 } : { width: 1280, height: 720 },
          audio: m ? { deviceId: { exact: m } } : true,
        });
        stream.current = s;
        if (vistaPrevia.current) vistaPrevia.current.srcObject = s;
        if (vistaVivo.current) vistaVivo.current.srcObject = s;
        setConectada(true);
        medir(s);
        const todos = await navigator.mediaDevices.enumerateDevices();
        const nombre = (d: MediaDeviceInfo, i: number, base: string) => ({ id: d.deviceId, nombre: d.label || `${base} ${i + 1}` });
        setCamaras(todos.filter((d) => d.kind === "videoinput").map((d, i) => nombre(d, i, "Cámara")));
        setMics(todos.filter((d) => d.kind === "audioinput").map((d, i) => nombre(d, i, "Micrófono")));
      } catch (e) {
        log(`No pude abrir la cámara o el micrófono: ${(e as Error).message}`, "error");
      }
    },
    [camara, mic, medir, log],
  );

  useEffect(() => {
    if (!enVivo) return;
    const id = setInterval(() => setSegundos(Math.floor((performance.now() - inicio.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [enVivo]);

  useEffect(
    () => () => {
      sub.current?.detener();
      grab.current?.detener();
      stream.current?.getTracks().forEach((t) => t.stop());
      if (analizador.current) cancelAnimationFrame(analizador.current.raf);
    },
    [],
  );

  const iniciar = () => {
    if (!stream.current) return;
    alIniciar();
    director.reiniciar();
    inicio.current = performance.now();
    setSegundos(0);
    const s = new Subtitulador(`vivo-${Date.now()}`, {
      alParcial: setParcial,
      alFinal: (seg) => {
        setUltimaFrase(seg.text);
        grab.current?.anotar(seg.text);
        director.recibir(seg);
      },
      alError: (m) => log(m, "error"),
    });
    const g = new Grabador(stream.current, (r) => {
      setReels((rs) => [r, ...rs]);
      log(`Reel cortado: «${r.titulo}» (${Math.round(r.duracionMs / 1000)} s)`);
    });
    s.iniciar(inicio.current);
    g.iniciar();
    sub.current = s;
    grab.current = g;
    registrarCorte((titulo) => grab.current?.cortar(titulo));
    setEnVivo(true);
    alCambiarVivo(true);
    requestAnimationFrame(() => {
      if (vistaVivo.current) vistaVivo.current.srcObject = stream.current;
    });
  };

  const terminar = () => {
    sub.current?.detener();
    grab.current?.detener("Cierre de la charla");
    director.terminar();
    registrarCorte(null);
    setEnVivo(false);
    alCambiarVivo(false);
    setParcial("");
    requestAnimationFrame(() => {
      if (vistaPrevia.current) vistaPrevia.current.srcObject = stream.current;
    });
  };

  /* ---------------- Preparación ---------------- */
  if (!enVivo) {
    return (
      <div className="absolute inset-0 z-40 overflow-y-auto bg-noche">
        <div className="mx-auto grid min-h-full max-w-[1200px] items-center gap-10 px-6 py-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div>
            <div className="relative aspect-video overflow-hidden rounded-[28px] border border-linea bg-noche-2">
              <video ref={vistaPrevia} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
              {!conectada && (
                <div className="absolute inset-0 grid place-items-center">
                  <button type="button" onClick={() => void conectar()} className="flex h-12 items-center gap-2.5 rounded-full bg-lima px-6 font-medium text-noche">
                    Permitir cámara y micrófono
                  </button>
                </div>
              )}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <Microfono size={18} className="shrink-0 text-tinta-2" />
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10" aria-label="Nivel del micrófono">
                <div className="h-full rounded-full bg-menta transition-[width] duration-75" style={{ width: `${Math.round(nivel * 100)}%` }} />
              </div>
              <span className="dato w-32 text-right text-tinta-3">{conectada ? (nivel > 0.08 ? "Te escucho" : "Hablá para probar") : "Sin micrófono"}</span>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div>
              <p className="dato text-tinta-3">Estudio</p>
              <h1 className="mt-3 text-[44px] leading-[0.95] font-extralight tracking-[-0.04em]">Antes de salir en vivo</h1>
              <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">
                Cuando empieces a hablar, el tablero se arma con lo que digas y cada idea que cierres se corta como reel.
              </p>
            </div>
            <label className="flex flex-col gap-2">
              <span className="dato text-tinta-3">Cámara</span>
              <select
                className="campo h-11"
                value={camara}
                disabled={!conectada}
                onChange={(e) => {
                  setCamara(e.target.value);
                  void conectar(e.target.value, mic);
                }}
              >
                <option value="">Por defecto</option>
                {camaras.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2">
              <span className="dato text-tinta-3">Micrófono</span>
              <select
                className="campo h-11"
                value={mic}
                disabled={!conectada}
                onChange={(e) => {
                  setMic(e.target.value);
                  void conectar(camara, e.target.value);
                }}
              >
                <option value="">Por defecto</option>
                {mics.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
            </label>
            {sinVoz && (
              <p className="rounded-2xl border border-vivo/40 px-4 py-3 text-[14px] text-tinta">
                Este navegador no transcribe en vivo. Abrí esta página en Chrome de escritorio.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!conectada || sinVoz}
                onClick={iniciar}
                className="flex h-13 items-center gap-2.5 rounded-full bg-lima px-6 text-base font-medium text-noche transition-opacity disabled:opacity-35"
              >
                <span className="size-2 rounded-full bg-vivo" />
                Iniciar transmisión
              </button>
              <button type="button" onClick={p.alHerramientas} className="h-13 rounded-full px-5 text-tinta-2 transition-colors hover:text-tinta">
                Herramientas
              </button>
            </div>
            {reels.length > 0 && <p className="dato text-tinta-3">La última charla dejó {reels.length} reels.</p>}
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- En vivo ---------------- */
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-30 flex h-16 items-center gap-6 border-b border-linea bg-noche/85 px-6 backdrop-blur">
        <span className="text-[17px] font-medium tracking-[-0.02em]">liveguide</span>
        <span className="dato flex items-center gap-2 text-tinta">
          <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
          En vivo · {reloj(segundos)}
        </span>
        <span className="dato ml-auto flex gap-5 text-tinta-3">
          <span>Motor {p.latenciaMs ? `${(p.latenciaMs / 1000).toFixed(1)} s` : "—"}</span>
          <span>{p.slides} slides</span>
          <span>{reels.length} reels</span>
        </span>
        <button type="button" onClick={p.alHerramientas} className="text-[14px] text-tinta-2 hover:text-tinta">
          Herramientas
        </button>
        <button type="button" onClick={terminar} className="h-9 rounded-full border border-vivo/60 px-4 text-[14px] text-tinta hover:bg-vivo/15">
          Terminar
        </button>
      </header>

      <aside className="absolute top-16 right-0 bottom-0 z-30 flex w-[340px] flex-col border-l border-linea bg-noche">
        <div className="p-4">
          <div className="relative aspect-video overflow-hidden rounded-2xl bg-noche-2">
            <video ref={vistaVivo} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
          </div>
        </div>
        <div className="flex items-center justify-between px-4 pb-3">
          <p className="text-[15px] font-normal">Reels</p>
          <button type="button" onClick={() => grab.current?.cortar("Corte manual", 2000)} className="dato text-tinta-2 hover:text-lima">
            Cortar ahora
          </button>
        </div>
        <ul className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
          {reels.length === 0 && (
            <li className="rounded-2xl border border-dashed border-linea px-4 py-6 text-center text-[14px] text-tinta-3">
              Cuando cierres una idea, el reel aparece acá.
            </li>
          )}
          {reels.map((r) => (
            <li key={r.id} className="overflow-hidden rounded-2xl bg-noche-2">
              {abierto === r.id ? (
                <>
                  <video src={r.url} controls autoPlay playsInline className="aspect-[9/16] w-full bg-black object-cover" />
                  <div className="flex justify-between gap-3 p-3">
                    <span className="truncate text-[14px]">{r.titulo}</span>
                    <a className="dato shrink-0 text-lima" href={r.url} download={`${r.id}.${r.tipo.includes("mp4") ? "mp4" : "webm"}`}>
                      Descargar
                    </a>
                  </div>
                </>
              ) : (
                <button type="button" onClick={() => setAbierto(r.id)} className="flex w-full items-center gap-3 p-3 text-left">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lima text-noche">
                    <Reel size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px]">{r.titulo}</span>
                    <span className="dato text-tinta-3">{Math.round(r.duracionMs / 1000)} s</span>
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </aside>

      {p.slides === 0 && (
        <div className="pointer-events-none absolute top-16 right-[340px] bottom-0 left-0 z-20 grid place-items-center px-10 text-center">
          <div>
            <p className="text-[clamp(28px,3vw,44px)] leading-tight font-extralight tracking-[-0.03em]">Empezá a hablar.</p>
            <p className="mt-3 text-[16px] text-tinta-2">El tablero se arma con lo que digas. La primera idea tarda unos segundos.</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute right-[340px] bottom-8 left-0 z-20 flex justify-center px-10">
        <p className="max-w-[920px] text-center text-[clamp(22px,2.2vw,32px)] leading-snug font-light [text-shadow:0_2px_24px_rgb(5_6_10)]">
          <span className="text-tinta-2">{ultimaFrase} </span>
          <span className="text-tinta underline decoration-lima decoration-2 underline-offset-[7px]">{parcial}</span>
        </p>
      </div>
    </>
  );
}
