import type { ReactNode } from "react";

export type Conexion = "apagado" | "conectando" | "conectado" | "error";

export const reloj = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** Segundos con coma decimal, a la rioplatense: 0,41 s. */
export const seg = (ms: number, decimales = 1) => `${(ms / 1000).toFixed(decimales).replace(".", ",")} s`;

export const extension = (tipo: string) => (tipo.includes("mp4") ? "mp4" : "webm");

/** Isotipo sin link: en vivo un clic accidental no puede sacar al speaker de la charla. */
export function Isotipo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.6" />
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </svg>
  );
}

/** Atajo de teclado, en mono chico. */
export function Tecla({ children }: { children: ReactNode }) {
  return (
    <kbd className="grid h-5 min-w-5 place-items-center rounded-md border border-white/15 px-1 font-mono text-[10px] text-tinta-3">
      {children}
    </kbd>
  );
}

export function PuntoConexion({ conexion }: { conexion: Conexion }) {
  // Monocromo: blanco = conectado, gris = conectando o apagado, anillo hueco = error.
  if (conexion === "error") return <span className="size-2 shrink-0 rounded-full border border-tinta-2" />;
  const color = conexion === "conectado" ? "bg-tinta" : "bg-tinta-3";
  return <span className={`size-1.5 shrink-0 rounded-full ${color} ${conexion === "conectando" ? "animate-pulse" : ""}`} />;
}

export function Cerrar({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function Descargar({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 4v11M8 11l4 4 4-4M5 19h14" />
    </svg>
  );
}

export function Atras({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

/** Acción principal (docs/sistema-visual.md): blanco sólido con texto noche. Una sola por pantalla. */
export const PRINCIPAL = "boton-primario";
/** Acción secundaria sobre negro: borde fino. Sobre slide o video va `boton-cristal`. */
export const CRISTAL = "boton";

export function Girar({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9a8.5 8.5 0 0 1 15-2.5L20.5 8M20 15a8.5 8.5 0 0 1-15 2.5L3.5 16" />
      <path d="M20.5 4v4h-4M3.5 20v-4h4" />
    </svg>
  );
}

export function Ajustes({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}

export function Qr({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM20 14v6h-3.5M14 20h0" />
    </svg>
  );
}

export function Camara({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 8.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM15.5 10.5l5-2.5v8l-5-2.5" />
    </svg>
  );
}

export function Celular({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <circle cx="12" cy="8.5" r="1.8" />
      <path d="M10.5 17.5h3" />
    </svg>
  );
}

/** Lo que la preparación y el escenario necesitan saber de la cámara del celular. */
export type BotonCelular = {
  /** Estado en una línea, o null si no hay nada en marcha. */
  texto: string | null;
  /** El video que sale es el del celular. */
  activa: boolean;
  /** Pide algo del speaker o está reconectando. */
  atencion: boolean;
  alAbrir: () => void;
};
