"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { posicion as posicionDe, type EstadoLienzo, type Paleta } from "@/core";
import type { FotoVisual } from "@/core/dominio/visual";
import { EscenarioVisual } from "../estudio/EscenarioVisual";
import { Isotipo } from "../estudio/comun";
import { PoliticaVisual } from "../estudio/politicaVisual";
import { Proyeccion } from "../estudio/Proyeccion";
import { QrCharla } from "../qr/QrCharla";

type Props = {
  lienzo: EstadoLienzo;
  paleta: Paleta;
  parciales: Record<string, string>;
  fuenteLista: boolean;
  codigo: string | null;
  qr: boolean;
  vivo: boolean;
  baseV2: boolean;
  /** Motor V2: la escena viva se proyecta en lugar de la slide. */
  visual?: FotoVisual | null;
};

/**
 * Lo que ve el público en el proyector: la slide a todo el ancho sobre negro, nada más.
 * Sin slides todavía, el QR para entrar desde el celular (la sala lo escanea mientras se acomoda).
 * Al moverse con ←/→ aparece un instante «3 / 7» abajo a la derecha, como en cualquier presentación.
 */
export function Proyectada({ lienzo, paleta, parciales, fuenteLista, codigo, qr, vivo, baseV2, visual = null }: Props) {
  const hay = Boolean(lienzo.actual && lienzo.slides[lienzo.actual]);
  const pos = posicionDe(lienzo, null);
  const [verPos, setVerPos] = useState(false);
  const clave = lienzo.actual;

  useEffect(() => {
    if (!clave) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVerPos(true);
    const t = setTimeout(() => setVerPos(false), 1800);
    return () => clearTimeout(t);
  }, [clave]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-black text-tinta">
      {visual?.plano ? (
        <div className="absolute inset-0">
          <EscenarioVisual foto={visual} pausa={false} />
        </div>
      ) : hay ? (
        <div className="absolute inset-0">
          <PoliticaVisual.Provider value={{ v2: baseV2 }}>
            <Proyeccion estado={lienzo} paleta={paleta} parciales={parciales} fuenteLista={fuenteLista} margen={0} aSangre />
          </PoliticaVisual.Provider>
        </div>
      ) : codigo ? (
        <div className="absolute inset-0">
          <QrCharla codigo={codigo} variante="proyector" />
        </div>
      ) : (
        <Espera vivo={vivo} />
      )}

      {/* El speaker abrió el QR en el estudio (Q): la sala lo ve en grande. */}
      <AnimatePresence>
        {qr && codigo && hay && (
          <motion.div
            key="qr"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 z-10 bg-noche"
          >
            <QrCharla codigo={codigo} variante="proyector" />
          </motion.div>
        )}
      </AnimatePresence>

      {pos && (
        <p
          aria-hidden
          className={`dato pointer-events-none absolute right-5 bottom-4 z-20 rounded-full bg-black/60 px-3 py-1.5 text-tinta-2 transition-opacity duration-500 ${verPos ? "opacity-100" : "opacity-0"}`}
        >
          {pos.n} / {pos.total}
        </p>
      )}
    </div>
  );
}

function Espera({ vivo }: { vivo: boolean }) {
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div className="flex flex-col items-center gap-6 text-center">
        <span className="flex items-center gap-3 text-[22px] font-medium tracking-[-0.02em]">
          <Isotipo size={28} />
          liveguide
        </span>
        <p className="text-[clamp(28px,3.2vw,48px)] leading-tight font-extralight tracking-[-0.035em] text-tinta-2">
          {vivo ? "La primera slide está por llegar." : "La charla empieza en breve."}
        </p>
      </div>
    </div>
  );
}
