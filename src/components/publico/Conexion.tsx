"use client";

import { motion } from "motion/react";
import { ETIQUETA_SENAL, resumirLatencia, senal, type EstadoRecepcion, type Senal } from "@/core/publico/recepcion";
import { useStore } from "@/core/react";
import { superficial } from "@/core/store";
import { Cerrar } from "./iconos";
import type { StoreCharla } from "./useCharla";

/** Etiqueta corta para la cabecera (la completa va en el diagnóstico y en el aviso). */
const CORTA: Record<Senal, string> = {
  conectando: "Conectando…",
  conectado: "Conectado",
  reconectando: "Reconectando…",
  "sin-conexion": "Sin conexión",
  "sin-estudio": "Sin speaker",
  desactualizado: "Recargar",
};

const selSenal = (s: EstadoRecepcion) => senal(s);

/** Tres barras de señal: llenas si anda, latiendo si está volviendo, apagadas y tachadas si no hay conexión. */
function Barras({ estado }: { estado: Senal }) {
  const bien = estado === "conectado";
  const volviendo = estado === "reconectando" || estado === "conectando";
  const tono = bien ? "text-tinta" : volviendo ? "text-tinta-2" : "text-tinta-3";
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden className={`${tono} ${volviendo ? "animate-pulse" : ""}`}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={1 + i * 5} y={9 - i * 4} width="3" height={4 + i * 4} rx="1" fill="currentColor" opacity={bien || (volviendo && i === 0) ? 1 : 0.35} />
      ))}
      {(estado === "sin-conexion" || estado === "desactualizado") && <path d="M1 1l14 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  );
}

/** Indicador honesto de la conexión. Tocarlo abre el diagnóstico. */
export function IndicadorConexion({ store, alAbrir }: { store: StoreCharla; alAbrir: () => void }) {
  const estado = useStore(store, selSenal);
  return (
    <button
      type="button"
      onClick={alAbrir}
      data-senal={estado}
      aria-label={`Conexión: ${ETIQUETA_SENAL[estado]}. Ver diagnóstico`}
      className="dato -mr-2 flex h-11 shrink-0 items-center gap-2 rounded-full px-2 text-tinta-2"
    >
      <Barras estado={estado} />
      <span className={estado === "conectado" ? "text-tinta-2" : "text-tinta"}>{CORTA[estado]}</span>
    </button>
  );
}

/** Franja sobre la slide cuando lo que se ve puede estar atrasado. */
export function AvisoConexion({ store, enVivo, alReintentar }: { store: StoreCharla; enVivo: boolean; alReintentar: () => void }) {
  const estado = useStore(store, selSenal);
  if (estado === "conectado" || estado === "conectando") return null;
  if (estado === "sin-estudio" && !enVivo) return null;
  const texto = {
    reconectando: "Reconectando… lo que ves puede estar atrasado.",
    "sin-conexion": "Sin conexión. Seguimos probando.",
    "sin-estudio": "Sin señal del speaker. Vuelve solo cuando reconecte.",
    desactualizado: "Hay una versión nueva de esta página.",
  }[estado];
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      role="status"
      className="glass-oscuro absolute inset-x-2 top-2 z-10 flex min-h-10 items-center justify-between gap-3 rounded-full py-1 pr-1.5 pl-4 text-[13px] leading-tight text-tinta"
    >
      <span>{texto}</span>
      {estado === "sin-conexion" && (
        <button type="button" onClick={alReintentar} className="shrink-0 rounded-full bg-tinta px-3 py-1.5 text-[12px] font-medium text-noche">
          Reintentar
        </button>
      )}
      {estado === "desactualizado" && (
        <button type="button" onClick={() => window.location.reload()} className="shrink-0 rounded-full bg-tinta px-3 py-1.5 text-[12px] font-medium text-noche">
          Recargar
        </button>
      )}
    </motion.div>
  );
}

const selDiag = (s: EstadoRecepcion) => ({
  senal: senal(s),
  n: s.n,
  rtt: s.reloj.rtt,
  desfase: s.reloj.desfase,
  ...s.diag,
});
const ms = (v: number | null) => (v === null ? "—" : `${v} ms`);

/**
 * Diagnóstico discreto del enlace: latencia medida (reloj del estudio en cada mensaje contra la
 * llegada, corregido con ping/pong), mensajes, pérdidas recuperadas y reconexiones.
 */
export function Diagnostico({ store, codigo, alCerrar, alReintentar }: { store: StoreCharla; codigo: string; alCerrar: () => void; alReintentar: () => void }) {
  const d = useStore(store, selDiag, superficial);
  const l = resumirLatencia(d.latencias);
  const filas: [string, string][] = [
    ["Estado", ETIQUETA_SENAL[d.senal]],
    ["Latencia · última", ms(l.ultima)],
    ["Latencia · mediana", ms(l.mediana)],
    ["Latencia · p95", ms(l.p95)],
    ["Ida y vuelta", ms(d.rtt)],
    ["Desfase de reloj", d.desfase === null ? "—" : `${d.desfase > 0 ? "+" : ""}${d.desfase} ms`],
    ["Mensajes", `${d.recibidos} · n ${d.n}`],
    ["Perdidos / repetidos", `${d.huecos} / ${d.duplicados}`],
    ["Fotos · pedidos", `${d.fotos} · ${d.pedidos}`],
    ["Reconexiones", String(d.reconexiones)],
  ];
  return (
    <div className="absolute inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Diagnóstico de la conexión">
      <motion.button type="button" aria-label="Cerrar" onClick={alCerrar} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 bg-noche/70" />
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="plano relative rounded-t-[28px] border-b-0 px-5 pt-4 pb-[max(env(safe-area-inset-bottom),20px)]"
      >
        <div className="flex items-center justify-between">
          <p className="dato text-tinta-2">Conexión · {codigo}</p>
          <button type="button" onClick={alCerrar} aria-label="Cerrar" className="-mr-2 grid size-11 place-items-center rounded-full text-tinta-2">
            <Cerrar size={18} />
          </button>
        </div>
        <dl className="mt-1 divide-y divide-linea" data-diagnostico data-latencia={l.mediana ?? ""}>
          {filas.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-[14px] text-tinta-2">{k}</dt>
              <dd className="dato text-tinta">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[12px] leading-snug text-tinta-3">La latencia compara el reloj del estudio en cada mensaje con el momento en que llega acá, corregida por el desfase entre relojes.</p>
        <button type="button" onClick={alReintentar} className="boton mt-4 w-full">
          Reconectar ahora
        </button>
      </motion.div>
    </div>
  );
}
