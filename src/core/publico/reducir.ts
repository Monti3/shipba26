import { instantaneaVacia, type EventoPublico, type Instantanea } from "../dominio/protocolo";

/**
 * Lado del público (celular). Mismo patrón que el estudio pero mucho más chico:
 * el estado es la última foto de la charla más cómo está la conexión.
 */
export type ConexionEspectador =
  | "conectando"
  /** El canal anda pero nadie emite: la charla no empezó o ya terminó. */
  | "esperando"
  | "conectado"
  | "error"
  /** El estudio habla un protocolo más nuevo: hay que recargar la página. */
  | "desactualizado";

export type EstadoEspectador = Instantanea & { conexion: ConexionEspectador };

export type EventoEspectador =
  | { tipo: "canal"; conexion: ConexionEspectador }
  | { tipo: "recibido"; evento: EventoPublico };

export const espectadorInicial = (): EstadoEspectador => ({ ...instantaneaVacia(), conexion: "conectando" });

export function reducirEspectador(e: EstadoEspectador, ev: EventoEspectador): EstadoEspectador {
  if (ev.tipo === "canal") {
    // «esperando» es un vencimiento: si ya llegó algo, no pisa a «conectado».
    if (ev.conexion === "esperando" && e.conexion === "conectado") return e;
    return e.conexion === ev.conexion ? e : { ...e, conexion: ev.conexion };
  }
  const p = ev.evento;
  switch (p.tipo) {
    case "instantanea":
      return { ...p.instantanea, conexion: "conectado" };
    case "estado":
      return { ...e, estado: p.estado, conexion: "conectado" };
    case "lienzo":
      return { ...e, lienzo: p.lienzo, conexion: "conectado" };
    case "subtitulo":
      return { ...e, sub: p.subtitulo };
    case "reel":
      return { ...e, reels: [p.reel, ...e.reels.filter((r) => r.id !== p.reel.id)] };
    case "hola":
      return e;
  }
}

/** Qué slide mira el celular: la que eligió, o la que está explicando el speaker. */
export function slideEnPantalla(e: EstadoEspectador, elegida: string | null) {
  const l = e.lienzo;
  if (!l) return { slide: null, siguiendo: true };
  const id = (elegida && l.slides[elegida] ? elegida : null) ?? l.actual ?? l.orden[l.orden.length - 1] ?? null;
  return { slide: id ? (l.slides[id] ?? null) : null, siguiendo: !elegida || elegida === l.actual };
}
