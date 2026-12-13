import { anunciarCharla, canalDe, Emisor, publicoDisponible, supabase } from "@/lib/publico";
import { deCable, EVENTOS_EN_CABLE } from "../dominio/protocolo";
import type { CanalEmisor, CanalReceptor } from "../puertos";

/** Si nadie contesta el «hola» en este tiempo, la charla no empezó (o ya terminó). */
const ESPERA_RESPUESTA_MS = 2500;

/**
 * Estudio → público por Supabase Realtime. Envuelve el `Emisor` actual, que ya guarda la foto
 * para el que entra tarde y frena el envío del tablero. `titulo` es lo que se anuncia en el vestíbulo.
 */
export function crearCanalEmisorSupabase(titulo: () => string = () => ""): CanalEmisor {
  let emisor: Emisor | null = null;
  let dejarDeAnunciar = () => {};
  return {
    disponible: () => publicoDisponible,
    abrir(codigo, alConexion) {
      this.cerrar();
      emisor = new Emisor(codigo, alConexion);
      dejarDeAnunciar = anunciarCharla(codigo, titulo);
    },
    publicar(e) {
      if (!emisor) return;
      switch (e.tipo) {
        case "instantanea":
          emisor.estado(e.instantanea.estado);
          emisor.subtitulo(e.instantanea.sub);
          if (e.instantanea.lienzo) emisor.lienzo(e.instantanea.lienzo);
          e.instantanea.reels.forEach((r) => emisor?.reel(r));
          return;
        case "estado":
          // La sala se deja de anunciar cuando la charla termina.
          if (!e.estado.vivo) {
            dejarDeAnunciar();
            dejarDeAnunciar = () => {};
          }
          return emisor.estado(e.estado);
        case "lienzo":
          return emisor.lienzo(e.lienzo);
        case "subtitulo":
          return emisor.subtitulo(e.subtitulo);
        case "reel":
          return emisor.reel(e.reel);
        case "hola":
          return;
      }
    },
    cerrar() {
      dejarDeAnunciar();
      dejarDeAnunciar = () => {};
      emisor?.cerrar();
      emisor = null;
    },
  };
}

/** Público ← estudio. Valida cada mensaje con el protocolo antes de entregarlo. */
export function crearCanalReceptorSupabase(): CanalReceptor {
  return {
    disponible: () => publicoDisponible,
    conectar(codigo, { alEvento, alConexion }) {
      const sb = supabase();
      if (!sb || !codigo) return () => {};
      alConexion("conectando");
      const canal = sb.channel(canalDe(codigo), { config: { broadcast: { self: false } } });
      for (const event of EVENTOS_EN_CABLE) {
        if (event === "hola") continue;
        canal.on("broadcast", { event }, ({ payload }) => {
          const d = deCable(event, payload);
          if (d.ok) alEvento(d.evento);
          else if (d.motivo === "version") alConexion("desactualizado");
        });
      }
      let espera: ReturnType<typeof setTimeout> | undefined;
      canal.subscribe((s) => {
        if (s === "SUBSCRIBED") {
          void canal.send({ type: "broadcast", event: "hola", payload: {} });
          espera = setTimeout(() => alConexion("esperando"), ESPERA_RESPUESTA_MS);
        } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") alConexion("error");
      });
      return () => {
        clearTimeout(espera);
        void sb.removeChannel(canal);
      };
    },
  };
}
