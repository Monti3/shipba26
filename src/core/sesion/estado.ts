import { BRIEF_POR_DEFECTO, type Brief } from "../dominio/brief";
import type { Lectura } from "../dominio/lectura";
import type { Medicion } from "../dominio/metricas";
import type { Reel } from "../dominio/reel";
import type { Segmento } from "../dominio/segmento";
import type { Modo, Sesion } from "../dominio/sesion";
import { lienzoVacio, type EstadoLienzo } from "../dominio/slide";

export type ConexionPublico = "apagado" | "conectando" | "conectado" | "error";

export type EntradaRegistro = { n: number; t: number; texto: string; tipo: "info" | "error" };
export const MAX_REGISTRO = 80;

/** Estado del director: cuándo leyó por última vez y si hay una lectura en vuelo. */
export type EstadoDirector = {
  /** Cuántos segmentos ya entraron en alguna lectura. */
  leidos: number;
  ultimaLecturaMs: number;
  enVuelo: boolean;
  otraPendiente: boolean;
  /** La charla terminó: se lee lo que falte sin esperar la cadencia. */
  finalizando: boolean;
  /** Sube con cada reinicio: descarta respuestas de una charla anterior. */
  generacion: number;
  ultima: { ms: number; hastaMs: number; lectura: Lectura } | null;
};

/**
 * TODO el estado de una sesión en vivo. Es la única fuente de verdad del estudio:
 * la UI lo lee con selectores y solo lo cambia despachando eventos.
 * Es serializable (sin Blobs, streams ni funciones): se puede guardar, mandar o reproducir.
 */
export type EstadoSesion = {
  sesion: Sesion;
  brief: Brief;
  modo: Modo;
  lienzo: EstadoLienzo;
  /** Código de las slides ricas mientras se escribe (por id de slide). */
  parciales: Record<string, string>;
  voz: { parcial: string; final: string; error: string | null };
  /** Segmentos finales de toda la charla. */
  segmentos: Segmento[];
  director: EstadoDirector;
  reels: Reel[];
  publico: { conexion: ConexionPublico };
  mediciones: Medicion[];
  registro: EntradaRegistro[];
};

export const directorInicial = (generacion = 0): EstadoDirector => ({
  leidos: 0,
  ultimaLecturaMs: 0,
  enVuelo: false,
  otraPendiente: false,
  finalizando: false,
  generacion,
  ultima: null,
});

export function estadoInicial(parcial: Partial<Pick<EstadoSesion, "brief" | "modo">> = {}): EstadoSesion {
  return {
    sesion: { id: "", codigo: null, fase: "preparacion", inicio: null, fin: null },
    brief: parcial.brief ?? BRIEF_POR_DEFECTO,
    modo: parcial.modo ?? "ia",
    lienzo: lienzoVacio(),
    parciales: {},
    voz: { parcial: "", final: "", error: null },
    segmentos: [],
    director: directorInicial(),
    reels: [],
    publico: { conexion: "apagado" },
    mediciones: [],
    registro: [],
  };
}
