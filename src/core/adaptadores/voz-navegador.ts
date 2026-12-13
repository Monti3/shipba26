import { reconocimientoDisponible, Subtitulador } from "@/lib/vivo";
import type { ReconocedorDeVoz } from "../puertos";

/** Voz con el reconocimiento del navegador (Chrome). Envuelve `Subtitulador` tal cual está. */
export function crearVozNavegador(): ReconocedorDeVoz {
  let actual: Subtitulador | null = null;
  return {
    disponible: reconocimientoDisponible,
    iniciar(sessionId, oyente) {
      actual?.detener();
      actual = new Subtitulador(sessionId, oyente);
      actual.iniciar();
    },
    detener() {
      actual?.detener();
      actual = null;
    },
  };
}
