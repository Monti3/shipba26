import { resumir, type Resumen } from "../dominio/metricas";
import { lienzoPublico, type EstadoCharla, type Instantanea, type ReelPublico } from "../dominio/protocolo";
import type { Reel } from "../dominio/reel";
import { VERSION_CHARLA, type Charla } from "../dominio/sesion";
import { slideActual } from "../dominio/slide";
import type { EstadoSesion } from "./estado";

/**
 * Proyecciones: vistas derivadas del estado. Nunca se guardan aparte; se calculan.
 * Sirven de selectores para la UI y de traducción hacia el público y el almacenamiento.
 */

export const selEnVivo = (e: EstadoSesion) => e.sesion.fase === "en-vivo";
export const selSlideActual = (e: EstadoSesion) => slideActual(e.lienzo);
export const selCantidadSlides = (e: EstadoSesion) => e.lienzo.orden.length;
export const selLatenciaDirector = (e: EstadoSesion): Resumen => resumir(e.mediciones, "director");

export const estadoCharla = (e: EstadoSesion): EstadoCharla => ({
  vivo: e.sesion.fase === "en-vivo",
  inicio: e.sesion.fase === "en-vivo" ? e.sesion.inicio : null,
});

/** Solo los reels que ya tienen URL pública viajan al público. */
export function reelPublico(r: Reel): ReelPublico | null {
  if (r.estado !== "publicado" || !r.urlPublica) return null;
  return { id: r.id, titulo: r.titulo, url: r.urlPublica, duracionMs: r.duracionMs, texto: r.texto };
}

/** La foto completa para el que entra tarde. */
export function instantaneaDe(e: EstadoSesion): Instantanea {
  return {
    estado: estadoCharla(e),
    lienzo: e.sesion.inicio === null ? null : lienzoPublico(e.lienzo, e.brief.paleta),
    reels: e.reels.flatMap((r) => reelPublico(r) ?? []),
    sub: { parcial: e.voz.parcial, final: e.voz.final },
  };
}

/** Lo que queda de la sesión para publicar y volver a ver. */
export function charlaDe(e: EstadoSesion): Charla {
  return {
    v: VERSION_CHARLA,
    sesion: e.sesion,
    brief: e.brief,
    segmentos: e.segmentos,
    lienzo: e.lienzo,
    // Las URL locales (blob:) mueren con la pestaña: no se publican.
    reels: e.reels.map((r) => ({ ...r, urlLocal: null })),
  };
}
