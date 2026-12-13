"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as EventoPuntero, type Ref } from "react";
import { Camara, Celular, Girar, type BotonCelular } from "./comun";

export type Esquina = "ai" | "ad" | "bi" | "bd";
export type Tamano = "chica" | "media" | "grande";

type Props = {
  video: Ref<HTMLVideoElement>;
  /** Espejo: solo con la cámara frontal (te ves como en un espejo). */
  espejo: boolean;
  /** Cuadro vertical 9:16 (celular) u horizontal 16:9. */
  retrato: boolean;
  esquina?: Esquina;
  tamano?: Tamano;
  /** Lugar que ocupan la cabecera y la barra de abajo, en px: la cámara nunca las pisa. */
  margen?: { arriba: number; abajo: number; lado: number };
  /** Cambiar entre cámara frontal y trasera. Sin esto, no se muestra el botón. */
  alGirar?: () => void;
  girando?: boolean;
  /** Usar el teléfono como cámara (QR privado del speaker). Sin esto, no se muestra el botón. */
  celular?: BotonCelular;
  className?: string;
};

const ANCHOS: Record<"retrato" | "apaisado", Record<Tamano, number>> = {
  retrato: { chica: 92, media: 128, grande: 196 },
  apaisado: { chica: 168, media: 230, grande: 380 },
};
const SIGUIENTE: Record<Tamano, Tamano> = { chica: "media", media: "grande", grande: "chica" };
const NOMBRE: Record<Tamano, string> = { chica: "chica", media: "mediana", grande: "grande" };

/**
 * La cámara del speaker como ventana flotante: se arrastra y se pega a la esquina más
 * cercana, cambia de tamaño y se minimiza a una pastilla. Vive sobre el contenido (slide,
 * aura), nunca lo empuja.
 */
export function CamaraFlotante({
  video,
  espejo,
  retrato,
  esquina: esquinaInicial = "ad",
  tamano: tamanoInicial = "media",
  margen = { arriba: 20, abajo: 20, lado: 20 },
  alGirar,
  girando = false,
  celular,
  className = "z-30",
}: Props) {
  const [esquina, setEsquina] = useState<Esquina>(esquinaInicial);
  const [tamano, setTamano] = useState<Tamano>(tamanoInicial);
  const [minimizada, setMinimizada] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  /** Rectángulo antes de un cambio, para animar hasta el nuevo lugar (FLIP). */
  const desde = useRef<DOMRect | null>(null);
  const arrastre = useRef<{ id: number; x: number; y: number; min: [number, number]; max: [number, number]; movio: boolean } | null>(null);

  const recordar = () => {
    desde.current = caja.current?.getBoundingClientRect() ?? null;
  };

  useLayoutEffect(() => {
    const el = caja.current;
    const a = desde.current;
    desde.current = null;
    if (!el || !a) return;
    const b = el.getBoundingClientRect();
    el.style.transition = "none";
    el.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
    void el.offsetWidth;
    el.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "";
  }, [esquina, tamano, minimizada]);

  const alBajar = (e: EventoPuntero<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = caja.current;
    const padre = el?.offsetParent as HTMLElement | null;
    if (!el || !padre) return;
    const r = el.getBoundingClientRect();
    const p = padre.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    el.style.transition = "none";
    arrastre.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      min: [p.left + 8 - r.left, p.top + 8 - r.top],
      max: [p.right - 8 - r.right, p.bottom - 8 - r.bottom],
      movio: false,
    };
  };

  const alMover = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    const el = caja.current;
    if (!a || !el || a.id !== e.pointerId) return;
    const dx = Math.min(a.max[0], Math.max(a.min[0], e.clientX - a.x));
    const dy = Math.min(a.max[1], Math.max(a.min[1], e.clientY - a.y));
    if (Math.abs(dx) + Math.abs(dy) > 6) a.movio = true;
    el.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const alSoltar = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    const el = caja.current;
    if (!a || !el || a.id !== e.pointerId) return;
    arrastre.current = null;
    const padre = (el.offsetParent as HTMLElement).getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!a.movio) {
      el.style.transform = "";
      return;
    }
    // Se pega a la esquina más cercana al centro de la ventana.
    const arriba = r.top + r.height / 2 < padre.top + padre.height / 2;
    const izquierda = r.left + r.width / 2 < padre.left + padre.width / 2;
    const nueva = `${arriba ? "a" : "b"}${izquierda ? "i" : "d"}` as Esquina;
    desde.current = r;
    el.style.transform = "";
    if (nueva === esquina) {
      // Misma esquina: vuelve a su lugar con la misma animación.
      const b = el.getBoundingClientRect();
      el.style.transform = `translate(${r.left - b.left}px, ${r.top - b.top}px)`;
      void el.offsetWidth;
      el.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "";
      desde.current = null;
    } else setEsquina(nueva);
  };

  const posicion: CSSProperties = {
    [esquina[0] === "a" ? "top" : "bottom"]:
      esquina[0] === "a" ? `calc(env(safe-area-inset-top, 0px) + ${margen.arriba}px)` : `calc(env(safe-area-inset-bottom, 0px) + ${margen.abajo}px)`,
    [esquina[1] === "i" ? "left" : "right"]:
      esquina[1] === "i" ? `calc(env(safe-area-inset-left, 0px) + ${margen.lado}px)` : `calc(env(safe-area-inset-right, 0px) + ${margen.lado}px)`,
  };
  const ancho = ANCHOS[retrato ? "retrato" : "apaisado"][tamano];
  const botones = tamano !== "chica";

  return (
    <div
      ref={caja}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
      aria-label="Tu cámara. Arrastrala a otra esquina."
      className={`absolute touch-none select-none ${className}`}
      style={posicion}
    >
      {minimizada && (
        <button
          type="button"
          onClick={() => {
            recordar();
            setMinimizada(false);
          }}
          className="glass-oscuro flex h-11 items-center gap-2 rounded-full pr-4 pl-3 text-[13px] text-tinta"
        >
          <Camara size={17} />
          Cámara
        </button>
      )}
      <div
        className={minimizada ? "pointer-events-none absolute size-px overflow-hidden opacity-0" : "relative cursor-grab overflow-hidden rounded-[20px] border border-white/15 bg-noche-2 shadow-[0_12px_40px_rgb(0_0_0/0.45)] active:cursor-grabbing"}
        style={minimizada ? undefined : { width: ancho, aspectRatio: retrato ? "9 / 16" : "16 / 9" }}
      >
        <video ref={video} autoPlay muted playsInline className={`pointer-events-none h-full w-full object-cover ${espejo ? "-scale-x-100" : ""} ${girando ? "opacity-40" : ""}`} />
        {!minimizada && (
          <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1.5">
            {alGirar && botones && (
              <Boton etiqueta="Cambiar entre cámara frontal y trasera" alClic={alGirar}>
                <Girar size={16} />
              </Boton>
            )}
            {celular && botones && (
              <Boton etiqueta={celular.texto ?? "Usar la cámara del celular"} alClic={celular.alAbrir} activo={celular.activa}>
                <Celular size={16} />
              </Boton>
            )}
            <Boton
              etiqueta={`Cámara ${NOMBRE[tamano]}. Cambiar tamaño`}
              alClic={() => {
                recordar();
                setTamano(SIGUIENTE[tamano]);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {tamano === "grande" ? <path d="M9 4v5H4M15 20v-5h5M9 9 4 4M15 15l5 5" /> : <path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6" />}
              </svg>
            </Boton>
            {botones && (
              <Boton
                etiqueta="Minimizar la cámara"
                alClic={() => {
                  recordar();
                  setMinimizada(true);
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
                  <path d="M6 12h12" />
                </svg>
              </Boton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Boton({ etiqueta, alClic, activo = false, children }: { etiqueta: string; alClic: () => void; activo?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={alClic}
      aria-pressed={activo || undefined}
      className={`grid size-9 place-items-center rounded-full backdrop-blur-md transition-colors ${activo ? "bg-tinta text-noche" : "bg-noche/55 text-tinta hover:bg-noche/80"}`}
    >
      {children}
    </button>
  );
}
