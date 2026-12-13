"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { Reel } from "@/design/icons";
import type { ReelVivo } from "@/lib/vivo";
import { Isotipo, PuntoConexion, reloj, Tecla, type Conexion } from "./comun";

export const ALTO_FRANJA = 72;
/** El tablero arranca debajo de la cámara (20 + 130 + aire): así la cámara flota sin tapar la slide. */
export const ALTO_FILA = 162;

type Props = {
  video: Ref<HTMLVideoElement>;
  segundos: number;
  parcial: string;
  ultimaFrase: string;
  slides: number;
  /** Ya hay voz: el carril rápido empieza a dibujar y la invitación sobra. */
  hablando: boolean;
  carrilRapido: string;
  carrilRico: string;
  ricoActivo: boolean;
  reels: number;
  aviso: ReelVivo | null;
  alVerAviso: () => void;
  codigo: string | null;
  conexion: Conexion;
  publicoActivo: boolean;
  bandejaAbierta: boolean;
  alPublico: () => void;
  alReels: () => void;
  alHerramientas: () => void;
  alTerminar: () => void;
};

/**
 * En vivo, «Tablero total»: el tablero es la pantalla. Fijo solo queda la marca con
 * el reloj, la cámara chica, la franja de subtítulos y los carriles del motor.
 * Los controles aparecen al mover el mouse y se van solos.
 */
export function Escenario({ video, ...p }: Props) {
  const [visibles, setVisibles] = useState(true);
  const [confirmar, setConfirmar] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const encima = useRef(false);

  useEffect(() => {
    const mostrar = () => {
      setVisibles(true);
      if (espera.current) clearTimeout(espera.current);
      espera.current = setTimeout(() => !encima.current && setVisibles(false), 2800);
    };
    mostrar();
    window.addEventListener("pointermove", mostrar);
    window.addEventListener("keydown", mostrar);
    return () => {
      window.removeEventListener("pointermove", mostrar);
      window.removeEventListener("keydown", mostrar);
      if (espera.current) clearTimeout(espera.current);
    };
  }, []);

  useEffect(() => {
    if (!confirmar) return;
    const t = setTimeout(() => setConfirmar(false), 3500);
    return () => clearTimeout(t);
  }, [confirmar]);

  const palabrasParcial = p.parcial.split(/\s+/).filter(Boolean).slice(-10);
  const colaFinal = p.ultimaFrase
    .split(/\s+/)
    .filter(Boolean)
    .slice(-Math.max(4, 16 - palabrasParcial.length))
    .join(" ");

  const controles = visibles || confirmar || p.bandejaAbierta;

  return (
    <>
      {/* Arriba a la izquierda: marca + en vivo; los controles se asoman al lado. */}
      <div className="absolute top-5 left-5 z-30 flex items-center gap-2">
        <div className="glass-oscuro flex h-11 items-center gap-3 rounded-full pr-4 pl-3">
          <Isotipo />
          <span className="text-[16px] font-medium tracking-[-0.02em]">liveguide</span>
          <span className="h-4 w-px bg-white/15" />
          <span className="dato flex items-center gap-2 text-tinta">
            <span className="relative grid size-2 place-items-center">
              <span className="absolute size-2 animate-ping rounded-full bg-vivo/60" />
              <span className="size-2 rounded-full bg-vivo" />
            </span>
            En vivo · {reloj(p.segundos)}
          </span>
        </div>

        <div
          onPointerEnter={() => (encima.current = true)}
          onPointerLeave={() => (encima.current = false)}
          className={`flex items-center gap-2 transition-[opacity,translate] duration-300 ease-salida ${controles ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-2 opacity-0"}`}
        >
          <Control alClic={p.alPublico} tecla="Q" etiqueta="Mostrar QR para el público">
            {p.publicoActivo ? <PuntoConexion conexion={p.conexion} /> : null}
            <span className="@max-5xl:hidden">Público</span>
            {p.codigo && p.publicoActivo && <span className="@max-5xl:hidden font-mono text-[12px] tracking-[0.08em] text-tinta-2">{p.codigo}</span>}
          </Control>
          <Control alClic={p.alReels} tecla="R" etiqueta="Abrir reels" activo={p.bandejaAbierta}>
            <Reel size={16} />
            <span className="@max-5xl:hidden">Reels</span>
            {p.reels > 0 && <span className="font-mono text-[12px] text-lima">{p.reels}</span>}
          </Control>
          <Control alClic={p.alHerramientas} tecla="H" etiqueta="Mesa de pruebas">
            <span className="@max-5xl:hidden">Herramientas</span>
          </Control>
          <button
            type="button"
            onClick={() => (confirmar ? p.alTerminar() : setConfirmar(true))}
            className={`flex h-11 items-center gap-2 rounded-full px-4 text-[14px] transition-colors ${
              confirmar ? "bg-vivo font-medium text-noche" : "glass-oscuro text-tinta hover:border-vivo/60"
            }`}
          >
            {confirmar ? "¿Terminar la charla? Sí" : "Terminar"}
          </button>
        </div>
      </div>

      {/* Arriba a la derecha: la cámara del speaker, chica. */}
      <div className="absolute top-5 right-5 z-30 h-[130px] w-[230px] overflow-hidden rounded-[18px] border border-white/15 bg-noche-2 shadow-[0_12px_40px_rgb(0_0_0/0.45)]">
        <video ref={video} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
      </div>

      {/* Aviso discreto: se cortó un reel. Va en la fila de arriba, a la izquierda de la cámara: nunca pisa la slide. */}
      <div
        aria-live="polite"
        className={`absolute top-5 right-[266px] z-30 transition-[opacity,translate] duration-500 ease-salida ${
          p.aviso && !p.bandejaAbierta ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
        }`}
      >
        {p.aviso && (
          <button type="button" onClick={p.alVerAviso} className="glass-oscuro flex h-11 w-[230px] items-center gap-2.5 rounded-full pr-4 pl-3 text-left">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lima text-noche">
              <Reel size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] leading-tight font-medium">Reel listo</span>
              <span className="block truncate text-[12px] leading-tight text-tinta-2">{p.aviso.titulo}</span>
            </span>
            <span className="dato text-lima">Ver</span>
          </button>
        )}
      </div>

      {p.slides === 0 && !p.hablando && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 grid place-items-center px-10 text-center" style={{ bottom: ALTO_FRANJA }}>
          <div>
            <p className="text-[clamp(32px,3.4vw,52px)] leading-tight font-extralight tracking-[-0.035em]">Empezá a hablar.</p>
            <p className="mt-3 text-[17px] text-tinta-2">El tablero se arma con tus ideas. La primera tarda unos segundos.</p>
          </div>
        </div>
      )}

      {/* Abajo: una línea de subtítulos y, a la derecha, los carriles del motor. */}
      <div
        className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-8 border-t border-linea bg-noche pr-6 pl-8"
        style={{ height: ALTO_FRANJA }}
      >
        <p className="flex min-w-0 flex-1 justify-end overflow-hidden text-[24px] leading-none font-light whitespace-nowrap" aria-live="off">
          {!colaFinal && palabrasParcial.length === 0 ? (
            <span className="text-tinta-3">Escuchando…</span>
          ) : (
            <>
              <span className="text-tinta-3">{colaFinal}&nbsp;</span>
              <span className="text-tinta underline decoration-lima decoration-2 underline-offset-[8px]">{palabrasParcial.join(" ")}</span>
            </>
          )}
        </p>
        <div className="flex w-[244px] shrink-0 flex-col gap-1.5 border-l border-linea pl-5 font-mono text-[10px] tracking-[0.06em] uppercase">
          <span className="flex justify-between gap-3 text-tinta-2">
            <span>Carril rápido</span>
            <span className="text-tinta">{p.carrilRapido}</span>
          </span>
          <span className="flex justify-between gap-3 text-tinta-2">
            <span>Carril rico</span>
            <span className={p.ricoActivo ? "text-lima" : "text-tinta"}>{p.carrilRico}</span>
          </span>
        </div>
      </div>
    </>
  );
}

function Control({
  alClic,
  tecla,
  etiqueta,
  activo = false,
  children,
}: {
  alClic: () => void;
  tecla: string;
  etiqueta: string;
  activo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={alClic}
      aria-label={etiqueta}
      title={`${etiqueta} (${tecla})`}
      className={`glass-oscuro flex h-11 items-center gap-2 rounded-full pr-2.5 pl-4 text-[14px] transition-colors hover:text-lima ${activo ? "text-lima" : "text-tinta"}`}
    >
      {children}
      <Tecla>{tecla}</Tecla>
    </button>
  );
}
