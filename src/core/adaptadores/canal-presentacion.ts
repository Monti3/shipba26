"use client";

import { aMensaje, CANAL_PRESENTACION, leerMensaje, type CuerpoPresentacion, type MensajePresentacion } from "../dominio/presentacion";

export type CanalPresentacion = {
  enviar: (cuerpo: CuerpoPresentacion) => void;
  cerrar: () => void;
};

/**
 * Canal entre el estudio y la ventana de proyección (mismo origen, misma compu).
 * BroadcastChannel anda en Chrome, Edge, Firefox y Safari ≥ 15.4, en Windows y macOS.
 * Lo que llega se valida (`leerMensaje`): otra pestaña vieja de LiveGuide no puede romper nada.
 */
export function abrirCanalPresentacion(alMensaje: (m: MensajePresentacion) => void): CanalPresentacion {
  if (typeof BroadcastChannel === "undefined") return { enviar: () => {}, cerrar: () => {} };
  const canal = new BroadcastChannel(CANAL_PRESENTACION);
  let abierto = true;
  canal.onmessage = (e) => {
    const m = leerMensaje(e.data);
    if (m) alMensaje(m);
  };
  return {
    enviar: (cuerpo) => {
      if (!abierto) return;
      try {
        canal.postMessage(aMensaje(cuerpo));
      } catch {}
    },
    cerrar: () => {
      abierto = false;
      canal.close();
    },
  };
}
