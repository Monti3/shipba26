"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReelPublico, Subtitulo } from "@/lib/publico";

/** `idea`: la idea en una frase. Es la de la slide que tiene el mismo título que el reel. */
export type Momento = ReelPublico & { idea?: string };

type Props = {
  /** Del más nuevo al más viejo. */
  momentos: Momento[];
  /** Lo que el speaker dice ahora: sigue a la vista mientras se mira el clip. */
  sub: Subtitulo;
  alCerrar: () => void;
};

const RAPIDO = 1.5;

/** Parte el texto en renglones cortos, sin cortar palabras. */
function renglones(texto: string, largo = 42): string[] {
  const salida: string[] = [];
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const ultimo = salida.at(-1);
    if (ultimo !== undefined && `${ultimo} ${palabra}`.length <= largo) salida[salida.length - 1] = `${ultimo} ${palabra}`;
    else salida.push(palabra);
  }
  return salida;
}

/** Los clips no traen el tiempo de cada palabra: se estima por el largo de cada renglón. */
function renglonEn(partes: string[], avance: number): string {
  const total = partes.reduce((n, p) => n + p.length, 0);
  let hasta = 0;
  for (const p of partes) {
    hasta += p.length;
    if (avance * total < hasta) return p;
  }
  return partes.at(-1) ?? "";
}

/** Ponerse al día sin soltar el vivo: un solo clip, rápido y sin sonido, y de vuelta a la charla. */
export function MePerdi({ momentos, sub, alCerrar }: Props) {
  // Se fija al abrir: si llega un clip nuevo, no cambia el que se está mirando.
  const [id, setId] = useState(momentos[0]?.id);
  const indice = Math.max(0, momentos.findIndex((m) => m.id === id));
  const momento = momentos[indice];
  const anterior = momentos[indice + 1];

  const video = useRef<HTMLVideoElement>(null);
  const [velocidad, setVelocidad] = useState(RAPIDO);
  const [avance, setAvance] = useState(0);
  const [termino, setTermino] = useState(false);
  const [falla, setFalla] = useState(false);
  const partes = useMemo(() => renglones(momento?.texto ?? ""), [momento?.texto]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = velocidad;
  }, [velocidad, id]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [alCerrar]);

  if (!momento) return null;

  const ir = (nuevo: string) => {
    setId(nuevo);
    setAvance(0);
    setTermino(false);
    setFalla(false);
  };
  const repetir = () => {
    setAvance(0);
    setTermino(false);
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    void v.play().catch(() => {});
  };
  // MediaRecorder no guarda la duración en el archivo: se usa la que midió el estudio.
  const faltan = Math.ceil(((1 - avance) * momento.duracionMs) / 1000 / velocidad);

  return (
    <div role="dialog" aria-modal="true" aria-label="Me perdí" className="absolute inset-0 z-50 flex flex-col bg-noche">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video
          key={momento.id}
          ref={video}
          src={momento.url}
          autoPlay
          muted
          playsInline
          onLoadedMetadata={(e) => (e.currentTarget.playbackRate = velocidad)}
          onTimeUpdate={(e) => setAvance(Math.min(1, (e.currentTarget.currentTime * 1000) / momento.duracionMs))}
          onEnded={() => {
            setAvance(1);
            setTermino(true);
          }}
          onError={() => setFalla(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(5_6_10/0.92)_0%,rgb(5_6_10/0.55)_30%,transparent_48%,transparent_60%,rgb(5_6_10/0.9)_100%)]" />

        <div className="absolute inset-x-0 top-0 px-5 pt-[max(env(safe-area-inset-top),16px)]">
          <div className="h-1 overflow-hidden rounded-full bg-white/20">
            <div className="h-full origin-left rounded-full bg-lima transition-transform duration-300 ease-linear" style={{ transform: `scaleX(${avance})` }} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="dato text-tinta-2">
              {indice === 0 ? "Lo último que dijo" : `Hace ${indice + 1} ideas`}
              {!termino && !falla && ` · ${faltan} s`}
            </p>
            <button
              type="button"
              onClick={() => setVelocidad((v) => (v === 1 ? RAPIDO : 1))}
              aria-label={`Velocidad ${velocidad}x, cambiar`}
              className="dato -my-2 grid h-11 min-w-14 place-items-center rounded-full border border-white/20 bg-noche/60 px-3 text-tinta"
            >
              {velocidad === 1 ? "1x" : "1,5x"}
            </button>
          </div>
          <h2 className="mt-3 text-[28px] leading-[1.1] font-medium tracking-[-0.02em] text-balance">{momento.titulo}</h2>
          {momento.idea && <p className="mt-2 text-[17px] leading-snug text-tinta/85">{momento.idea}</p>}
        </div>

        {termino || falla ? (
          <div className="absolute inset-0 grid place-items-center bg-noche/60 pt-32">
            <div className="text-center">
              <p className="text-[24px] font-medium">{falla ? "No se pudo cargar el video." : "Ya estás al día."}</p>
              {!falla && (
                <button type="button" onClick={repetir} className="mt-3 h-11 rounded-full border border-white/25 bg-noche/60 px-5 text-tinta">
                  Verlo otra vez
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="absolute inset-x-5 bottom-5 text-center text-[22px] leading-tight font-medium text-balance">{renglonEn(partes, avance)}</p>
        )}
      </div>

      <div className="shrink-0 border-t border-linea px-5 pt-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        <p className="dato flex items-center gap-2 text-tinta-2">
          <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
          Ahora está diciendo
        </p>
        {/* Alto fijo y pegado abajo: siempre se ven las últimas palabras y nada salta. */}
        <div className="mt-1.5 flex h-[3lh] flex-col justify-end overflow-hidden text-[16px] leading-snug">
          <p>
            <span className="text-tinta-2">{sub.final} </span>
            <span className="text-tinta">{sub.parcial}</span>
          </p>
        </div>
        <div className="mt-4 flex gap-3">
          {anterior && (
            <button type="button" onClick={() => ir(anterior.id)} className="h-14 shrink-0 rounded-full border border-linea px-5 text-tinta-2">
              Idea anterior
            </button>
          )}
          <button type="button" onClick={alCerrar} className="h-14 flex-1 rounded-full bg-lima px-5 text-[17px] font-medium text-noche">
            Volver al vivo
          </button>
        </div>
      </div>
    </div>
  );
}
