import { canalDe, nuevoRealtime, publicoDisponible } from "@/lib/publico";
import { EVENTO_ESTUDIO, EVENTO_PUBLICO, firmar, leerMensajeEstudio, type CuerpoPublico, type MensajeEstudio } from "../dominio/enlace";

export type TransporteEspectador = { enviar: (m: CuerpoPublico) => void; cerrar: () => void };

export const enlaceDisponible = () => publicoDisponible;

/**
 * Un intento de conexión del celular al canal de la charla. Avisa «abierto» cuando quedó suscripto y
 * «caido» una sola vez si algo falla; no reintenta (eso lo decide `core/publico/recepcion.ts`).
 * Cada mensaje se valida antes de entregarlo.
 */
export function abrirEnlace(
  codigo: string,
  oyente: { alMensaje: (m: MensajeEstudio) => void; alEstado: (e: "abierto" | "caido") => void; alIncompatible: () => void },
): TransporteEspectador {
  const cliente = nuevoRealtime();
  let cerrado = false;
  let caido = false;
  const caer = () => {
    if (cerrado || caido) return;
    caido = true;
    oyente.alEstado("caido");
  };
  if (!cliente) {
    queueMicrotask(caer);
    return { enviar: () => {}, cerrar: () => void (cerrado = true) };
  }
  const canal = cliente.channel(canalDe(codigo), { config: { broadcast: { self: false, ack: false } } });
  canal.on("broadcast", { event: EVENTO_ESTUDIO }, ({ payload }) => {
    if (cerrado) return;
    const leido = leerMensajeEstudio(payload);
    if (leido.ok) oyente.alMensaje(leido.mensaje);
    else if (leido.motivo === "version") oyente.alIncompatible();
  });
  canal.subscribe((estado) => {
    if (cerrado) return;
    if (estado === "SUBSCRIBED") {
      if (!caido) oyente.alEstado("abierto");
    } else caer(); // CHANNEL_ERROR, TIMED_OUT o CLOSED
  });
  return {
    enviar(m) {
      if (cerrado || caido) return;
      void canal.send({ type: "broadcast", event: EVENTO_PUBLICO, payload: firmar(m) }).catch(() => {});
    },
    cerrar() {
      if (cerrado) return;
      cerrado = true;
      void cliente.removeAllChannels().catch(() => {});
    },
  };
}
