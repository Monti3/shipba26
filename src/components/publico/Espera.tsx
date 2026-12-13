"use client";

import { motion } from "motion/react";
import { Marca } from "@/components/home/Marca";
import { Aura } from "@/design/aura/Aura";
import type { Conexion } from "./useCharla";

/** Antes de que arranque (o sin señal): el aura viva y un mensaje tranquilo. Nunca un error crudo. */
export function Espera({ codigo, conexion, alReintentar }: { codigo: string; conexion: Conexion | "sin-servicio"; alReintentar?: () => void }) {
  const textos = {
    conectando: { t: "Conectando con la charla", d: "Un segundo." },
    esperando: { t: "La charla empieza en un momento", d: "Dejá esta pantalla abierta: el tablero aparece solo cuando el speaker arranque." },
    conectado: { t: "La charla empieza en un momento", d: "" },
    error: { t: "Se cortó la señal", d: "Revisá tu conexión. Volvemos a intentar solos; si no, tocá abajo." },
    "sin-servicio": { t: "Esta charla todavía no se puede seguir desde el celular", d: "Falta activar el servicio en vivo. Pedile al equipo que lo conecte." },
  }[conexion];

  return (
    <div className="relative h-dvh overflow-hidden bg-noche">
      <Aura className="absolute inset-0" seed={1.7} depth={0.6} speed={0.8} />

      <header className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),18px)]">
        <span className="glass-oscuro flex h-11 items-center rounded-full pr-4 pl-3">
          <Marca />
        </span>
        {codigo && <span className="dato glass-oscuro flex h-11 items-center rounded-full px-4 text-tinta">{codigo}</span>}
      </header>

      <div className="absolute inset-x-5 bottom-[max(calc(env(safe-area-inset-bottom)+20px),28px)]">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="glass-oscuro rounded-[30px] p-6"
        >
          <div className="flex items-center gap-2.5">
            <span className="relative grid size-3 place-items-center">
              <span className={`absolute size-3 rounded-full ${conexion === "error" ? "bg-tinta-3" : "animate-ping bg-lima/60"}`} />
              <span className={`relative size-2 rounded-full ${conexion === "error" ? "bg-tinta-3" : "bg-lima"}`} />
            </span>
            <span className="dato text-tinta-2">{conexion === "error" ? "Sin señal" : conexion === "conectando" ? "Conectando" : "Esperando al speaker"}</span>
          </div>
          <h1 className="mt-4 text-[34px] leading-[1.02] font-extralight tracking-[-0.04em] text-balance">{textos.t}</h1>
          {textos.d && <p className="mt-3 text-[15px] leading-snug text-tinta-2">{textos.d}</p>}
          {conexion === "error" && alReintentar && (
            <button type="button" onClick={alReintentar} className="mt-5 h-12 w-full rounded-full bg-lima font-medium text-noche">
              Reintentar
            </button>
          )}
        </motion.div>
      </div>
    </div>
  );
}
