"use client";

import { motion } from "motion/react";
import { Marca } from "@/components/home/Marca";
import { Motivo } from "@/design/Motivo";
import type { Conexion } from "./useCharla";

/** Antes de que arranque (o sin señal): negro, el motivo respirando y un mensaje tranquilo. Nunca un error crudo. */
export function Espera({ codigo, conexion, alReintentar }: { codigo: string; conexion: Conexion | "sin-servicio"; alReintentar?: () => void }) {
  const textos = {
    conectando: { t: "Conectando con la charla", d: "Un segundo." },
    esperando: { t: "La charla empieza en un momento", d: "Dejá esta pantalla abierta: la primera slide aparece sola cuando el speaker arranque." },
    conectado: { t: "La charla empieza en un momento", d: "" },
    error: { t: "Se cortó la señal", d: "Revisá tu conexión. Volvemos a intentar solos; si no, tocá abajo." },
    "sin-servicio": { t: "Esta charla todavía no se puede seguir desde el celular", d: "Falta activar el servicio en vivo. Pedile al equipo que lo conecte." },
  }[conexion];
  const apagado = conexion === "error" || conexion === "sin-servicio";

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-noche px-5 pb-[max(calc(env(safe-area-inset-bottom)+20px),28px)]">
      <header className="relative z-10 flex h-14 shrink-0 items-center justify-between pt-[env(safe-area-inset-top)]">
        <Marca />
        {codigo && <span className="chip h-8 px-3 text-[11px] tracking-[0.14em] text-tinta">{codigo}</span>}
      </header>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        <Motivo modo={apagado ? "quieto" : "espera"} className={`w-[min(52vw,34dvh,240px)] ${apagado ? "opacity-45" : ""}`} />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 mx-auto w-full max-w-[520px]"
      >
        <div className="flex items-center gap-2.5">
          <span className="punto" data-late={apagado ? undefined : ""} data-apagado={apagado ? "" : undefined} />
          <span className="dato text-tinta-2">{conexion === "error" ? "Sin señal" : conexion === "sin-servicio" ? "Sin servicio" : conexion === "conectando" ? "Conectando" : "Esperando al speaker"}</span>
        </div>
        <h1 className="mt-4 text-[34px] leading-[1.04] font-light tracking-[-0.045em] text-balance">{textos.t}</h1>
        {textos.d && <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">{textos.d}</p>}
        {conexion === "error" && alReintentar && (
          <button type="button" onClick={alReintentar} className="boton-primario mt-6 h-12 w-full">
            Reintentar
          </button>
        )}
      </motion.div>
    </div>
  );
}
