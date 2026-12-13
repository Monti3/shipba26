"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Director } from "@/lib/director";
import { Grabador, reconocimientoDisponible, Subtitulador, type ReelVivo } from "@/lib/vivo";

type Props = {
  director: Director;
  /** Registra qué hacer cuando el motor cierra una idea (lectura «nueva»): cortar un reel. */
  registrarCorte: (fn: ((tituloAnterior: string) => void) | null) => void;
  alIniciar: () => void;
  log: (texto: string, tipo?: "info" | "error") => void;
};

type Dispositivo = { id: string; nombre: string };

/**
 * Estudio en vivo: cámara + micrófono → subtítulos → motor (director) y reels
 * cortados al cierre de cada idea. Panel flotante abajo a la izquierda.
 */
export function PanelEnVivo({ director, registrarCorte, alIniciar, log }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const sub = useRef<Subtitulador | null>(null);
  const grab = useRef<Grabador | null>(null);
  const inicio = useRef(0);

  const [abierto, setAbierto] = useState(false);
  const [camaras, setCamaras] = useState<Dispositivo[]>([]);
  const [mics, setMics] = useState<Dispositivo[]>([]);
  const [camara, setCamara] = useState("");
  const [mic, setMic] = useState("");
  const [conectada, setConectada] = useState(false);
  const [enVivo, setEnVivo] = useState(false);
  const [parcial, setParcial] = useState("");
  const [ultimaFrase, setUltimaFrase] = useState("");
  const [reels, setReels] = useState<ReelVivo[]>([]);
  const [verReels, setVerReels] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const sinVoz = typeof window !== "undefined" && !reconocimientoDisponible();

  const listar = useCallback(async () => {
    const todos = await navigator.mediaDevices.enumerateDevices();
    const nombre = (d: MediaDeviceInfo, i: number, base: string) => ({ id: d.deviceId, nombre: d.label || `${base} ${i + 1}` });
    setCamaras(todos.filter((d) => d.kind === "videoinput").map((d, i) => nombre(d, i, "Cámara")));
    setMics(todos.filter((d) => d.kind === "audioinput").map((d, i) => nombre(d, i, "Micrófono")));
  }, []);

  const conectar = useCallback(async (cam = camara, m = mic) => {
    try {
      stream.current?.getTracks().forEach((t) => t.stop());
      const s = await navigator.mediaDevices.getUserMedia({
        video: cam ? { deviceId: { exact: cam }, width: 1280, height: 720 } : { width: 1280, height: 720 },
        audio: m ? { deviceId: { exact: m } } : true,
      });
      stream.current = s;
      if (video.current) video.current.srcObject = s;
      setConectada(true);
      await listar();
      log("Cámara y micrófono conectados");
    } catch (e) {
      log(`No pude abrir la cámara o el micrófono: ${(e as Error).message}`, "error");
    }
  }, [camara, mic, listar, log]);


  useEffect(() => {
    if (!enVivo) return;
    const id = setInterval(() => setSegundos(Math.floor((performance.now() - inicio.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [enVivo]);

  const iniciar = () => {
    if (!stream.current) return;
    alIniciar();
    director.reiniciar();
    inicio.current = performance.now();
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
    log("Transmisión iniciada");
  };

  const detener = () => {
    sub.current?.detener();
    grab.current?.detener("Cierre de la charla");
    director.terminar();
    registrarCorte(null);
    setEnVivo(false);
    setParcial("");
    log("Transmisión detenida");
  };

  useEffect(
    () => () => {
      sub.current?.detener();
      grab.current?.detener();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const tiempo = `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;

  return (
    <>
      {/* Subtítulos en vivo: lo último dicho y lo que se está diciendo. */}
      {enVivo && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-6">
          <p className="glass-oscuro max-w-[960px] rounded-2xl px-5 py-3 text-center text-[22px] leading-snug font-light">
            <span className="text-tinta-2">{ultimaFrase} </span>
            <span className="text-tinta underline decoration-lima decoration-2 underline-offset-[6px]">{parcial}</span>
          </p>
        </div>
      )}

      <section className="glass-oscuro absolute top-32 left-6 z-30 w-[300px] overflow-hidden rounded-3xl">
        <div className="relative aspect-video bg-black">
          <video ref={video} autoPlay muted playsInline className="h-full w-full object-cover" />
          {!conectada && (
            <button type="button" onClick={() => void conectar()} className="boton-primario absolute inset-0 m-auto h-11 w-fit px-5">
              Conectar cámara
            </button>
          )}
          {enVivo && (
            <span className="dato absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1">
              <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
              En vivo · {tiempo}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5 p-3 text-sm">
          {sinVoz && <p className="text-vivo">Este navegador no transcribe en vivo: abrilo en Chrome.</p>}
          <div className="flex gap-2">
            {!enVivo ? (
              <button type="button" className="boton-primario flex-1" disabled={!conectada || sinVoz} onClick={iniciar}>
                Iniciar transmisión
              </button>
            ) : (
              <button type="button" className="boton flex-1" onClick={detener}>
                Detener
              </button>
            )}
            <button
              type="button"
              className="boton"
              disabled={!enVivo}
              onClick={() => grab.current?.cortar("Corte manual", 2000)}
              title="Cortar un reel ahora"
            >
              Cortar
            </button>
            <button type="button" className="boton" onClick={() => setVerReels((v) => !v)}>
              Reels {reels.length}
            </button>
          </div>
          <button type="button" className="dato text-left text-tinta-3 hover:text-tinta" onClick={() => setAbierto((a) => !a)}>
            {abierto ? "Ocultar dispositivos" : "Elegir cámara y micrófono"}
          </button>
          {abierto && (
            <div className="flex flex-col gap-2">
              <select className="campo" value={camara} onChange={(e) => { setCamara(e.target.value); if (conectada) void conectar(e.target.value, mic); }} disabled={enVivo} aria-label="Cámara">
                <option value="">Cámara por defecto</option>
                {camaras.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
              <select className="campo" value={mic} onChange={(e) => { setMic(e.target.value); if (conectada) void conectar(camara, e.target.value); }} disabled={enVivo} aria-label="Micrófono">
                <option value="">Micrófono por defecto</option>
                {mics.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {verReels && (
        <aside className="glass-oscuro absolute top-24 right-6 bottom-6 z-30 flex w-[340px] flex-col overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between border-b border-linea px-4 py-3">
            <b className="font-medium">Reels de esta charla</b>
            <button type="button" className="dato text-tinta-3 hover:text-tinta" onClick={() => setVerReels(false)}>
              Cerrar
            </button>
          </div>
          <ul className="flex flex-col gap-4 overflow-y-auto p-4">
            {reels.length === 0 && <li className="text-sm text-tinta-2">Cada vez que se cierra una idea se corta un reel acá.</li>}
            {reels.map((r) => (
              <li key={r.id} className="flex flex-col gap-2">
                <video src={r.url} controls playsInline className="aspect-[9/16] w-full rounded-2xl bg-black object-cover" />
                <p className="text-[15px] font-normal">{r.titulo}</p>
                {r.texto && <p className="text-[13px] text-tinta-2">{r.texto}</p>}
                <a className="dato text-lima" href={r.url} download={`${r.id}.${r.tipo.includes("mp4") ? "mp4" : "webm"}`}>
                  Descargar · {Math.round(r.duracionMs / 1000)} s
                </a>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </>
  );
}
