"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { esEnsayo, modoMotorDesde, V2_VISIBLE } from "@/core/dominio/motor";
import { Prototipo } from "../Prototipo";

/** El ensayo V2 se baja aparte: el estudio V1 no carga ni una línea del laboratorio. */
const LaboratorioV2 = dynamic(() => import("../laboratorio/LaboratorioV2").then((m) => m.LaboratorioV2), {
  ssr: false,
  loading: () => <EsperaEnsayo />,
});

/**
 * Frontera cliente del estudio: una sola decisión de modo por sesión, leída de la URL.
 * - /vivo            → Prototipo V1, igual que siempre.
 * - /vivo?escena=1   → Prototipo con la escena de Codex.
 * - /vivo?motor=v2   → Estudio EN VIVO con el motor V2 (transmite, graba, publica).
 * - /vivo?motor=v2&ensayo=1 → Laboratorio V2 (YouTube, A/B): NO monta PanelEnVivo, cámara, sala ni emisor.
 *
 * Con cacheComponents, `useSearchParams` hace que este límite se dibuje en el cliente: la página lo
 * envuelve en <Suspense> con un respaldo quieto, EsperaEstudio (ver src/app/vivo/page.tsx).
 */
export function ElegirMotor() {
  const busqueda = useSearchParams();
  // La decisión se toma al montar y no cambia mientras dure: pasar de un motor a otro es
  // navegar de nuevo (carga completa o una visita nueva vía EstudioFresco), nunca un cambio en caliente.
  const [modo] = useState(() => {
    const m = modoMotorDesde(busqueda);
    return !V2_VISIBLE && m === "v2" ? "v1" : m;
  });
  const [ensayo] = useState(() => V2_VISIBLE && esEnsayo(busqueda));
  if (ensayo) return <LaboratorioV2 />;
  return <Prototipo motor={modo} />;
}

export function EsperaEnsayo() {
  return (
    <div className="grid h-dvh w-full place-items-center bg-[var(--lg-tinta)] text-[var(--lg-papel)]">
      <p className="dato text-tinta-3">Motor V2 · Ensayo</p>
    </div>
  );
}

/** Respaldo de /vivo mientras se decide el modo: quieto a propósito (sin cámara, sala ni botones). */
export function EsperaEstudio() {
  return (
    <div className="grid h-dvh w-full place-items-center bg-noche" aria-busy="true">
      <p className="dato text-tinta-3">Estudio</p>
    </div>
  );
}
