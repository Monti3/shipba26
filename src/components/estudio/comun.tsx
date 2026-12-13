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
      <circle cx="12" cy="12" r="4" fill="var(--color-lima)" />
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
  const color = conexion === "conectado" ? "bg-menta" : conexion === "error" ? "bg-vivo" : "bg-tinta-3";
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
