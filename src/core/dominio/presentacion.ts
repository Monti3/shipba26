import { z } from "zod";
import { PaletaSchema } from "./brief";
import { LienzoSchema, type EstadoLienzo } from "./slide";
import { FotoVisual } from "./visual";

/**
 * Modo presentación: las slides a pantalla completa en la pantalla que elija el speaker
 * (proyector, TV, segundo monitor), mientras el estudio sigue en la suya como vista del presentador.
 *
 * El estudio y la ventana de proyección son dos ventanas del mismo origen: se hablan por un
 * BroadcastChannel con estos mensajes. Cruzan un borde, así que se validan al llegar.
 */

export const CANAL_PRESENTACION = "lg-presentacion";
export const VERSION_PRESENTACION = 1;
/** La proyección avisa que sigue abierta cada tanto; si se calla más que esto, se da por cerrada. */
export const LATIDO_PROYECCION_MS = 1500;
export const SILENCIO_PROYECCION_MS = 5000;

/** Hacia dónde se mueve la slide proyectada (teclado, control remoto de presentaciones o botones). */
export const DIRECCIONES = ["anterior", "siguiente", "vivo"] as const;
export const DireccionSchema = z.enum(DIRECCIONES);
export type Direccion = z.infer<typeof DireccionSchema>;

/** Estudio → proyección: todo lo necesario para dibujar, sin nada del estudio (voz, cámara, reels). */
export const FotoPresentacionSchema = z.object({
  lienzo: LienzoSchema,
  paleta: PaletaSchema,
  /** Slide elegida a mano; null = sigue a la charla. */
  fijada: z.string().nullable(),
  /** Código de la charla: antes de la primera slide, la proyección muestra el QR para entrar. */
  codigo: z.string().nullable(),
  /** El speaker abrió el QR en el estudio: el público lo ve en grande. */
  qr: z.boolean(),
  vivo: z.boolean(),
  /** El proyector usa el mismo dibujo base que el estudio, incluso al retroceder. */
  baseV2: z.boolean().optional(),
  /** Motor V2: la escena viva (unos cientos de bytes). Si está, se proyecta en lugar de la slide. */
  visual: FotoVisual.nullable().optional(),
});
export type FotoPresentacion = z.infer<typeof FotoPresentacionSchema>;

export const MensajePresentacionSchema = z.discriminatedUnion("tipo", [
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("foto"), foto: FotoPresentacionSchema }),
  /** Código a medio escribir de la slide interactiva proyectada: la proyección dibuja en vivo. */
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("parcial"), id: z.string(), texto: z.string().nullable() }),
  /** Proyección → estudio: «estoy abierta» (al cargar y cada LATIDO_PROYECCION_MS). Pide la foto si no la tiene. */
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("latido"), pedirFoto: z.boolean() }),
  /** Proyección → estudio: el control remoto o el teclado de la proyección mueven la slide. */
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("navegar"), hacia: DireccionSchema }),
  /** Proyección → estudio: se cerró la ventana. */
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("adios") }),
  /** Estudio → proyección: «dejar de presentar», o el estudio se cerró. */
  z.object({ v: z.literal(VERSION_PRESENTACION), tipo: z.literal("fin") }),
]);
export type MensajePresentacion = z.infer<typeof MensajePresentacionSchema>;

type SinVersion<T> = T extends unknown ? Omit<T, "v"> : never;
export type CuerpoPresentacion = SinVersion<MensajePresentacion>;

export const aMensaje = (cuerpo: CuerpoPresentacion): MensajePresentacion => ({ v: VERSION_PRESENTACION, ...cuerpo }) as MensajePresentacion;

/** Lo que llega por el canal: un mensaje válido o null (otra versión, otra app, basura). */
export function leerMensaje(dato: unknown): MensajePresentacion | null {
  const r = MensajePresentacionSchema.safeParse(dato);
  return r.success ? r.data : null;
}

/* ------------------------------------------------------------------ */
/* Qué slide se proyecta                                               */
/* ------------------------------------------------------------------ */

/** La slide en pantalla: la fijada si sigue existiendo; si no, la que está explicando el speaker. */
export function slideProyectada(l: EstadoLienzo, fijada: string | null): string | null {
  if (fijada && l.slides[fijada]) return fijada;
  return l.actual;
}

/**
 * Mover la slide proyectada, como en cualquier presentación (←/→, control remoto).
 * Devuelve la nueva `fijada`: null cuando vuelve a seguir la charla en vivo.
 * Avanzar hasta la slide en vivo (o más allá) también vuelve al vivo.
 */
export function navegar(l: EstadoLienzo, fijada: string | null, hacia: Direccion): string | null {
  if (hacia === "vivo" || l.orden.length === 0) return null;
  const vista = slideProyectada(l, fijada);
  const i = vista ? l.orden.indexOf(vista) : l.orden.length - 1;
  const vivo = l.actual ? l.orden.indexOf(l.actual) : l.orden.length - 1;
  if (hacia === "anterior") {
    const destino = l.orden[Math.max(0, i - 1)];
    return destino === l.actual ? null : destino;
  }
  const j = i + 1;
  if (j >= l.orden.length || j === vivo) return null;
  return l.orden[j];
}

/** «3 de 7»: dónde está la slide proyectada en la charla. */
export function posicion(l: EstadoLienzo, fijada: string | null): { n: number; total: number; enVivo: boolean } | null {
  const id = slideProyectada(l, fijada);
  if (!id) return null;
  return { n: l.orden.indexOf(id) + 1, total: l.orden.length, enVivo: id === l.actual };
}

/* ------------------------------------------------------------------ */
/* Pantallas                                                            */
/* ------------------------------------------------------------------ */

/** Una pantalla conectada, en idioma del dominio (lo que da la Window Management API, sin el objeto). */
export type Pantalla = {
  id: string;
  etiqueta: string;
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number;
  principal: boolean;
  /** La del notebook. */
  interna: boolean;
  /** Donde está ahora el estudio. */
  actual: boolean;
};

/** Nombre legible: el que da el sistema; si no lo da, uno que se entienda en el escenario. */
export function nombrePantalla(p: Pantalla, i: number): string {
  const etiqueta = p.etiqueta.trim();
  if (etiqueta) return etiqueta;
  if (p.interna) return "Pantalla del notebook";
  return `Pantalla ${i + 1}`;
}

/**
 * La que conviene proponer: nunca donde está el estudio; entre las otras, una externa
 * (proyector, TV) antes que la del notebook, y la más grande. null si hay una sola.
 */
export function pantallaSugerida(pantallas: Pantalla[]): Pantalla | null {
  const otras = pantallas.filter((p) => !p.actual);
  if (!otras.length) return null;
  return [...otras].sort((a, b) => Number(a.interna) - Number(b.interna) || b.ancho * b.alto - a.ancho * a.alto)[0];
}

/** Las pantallas en su disposición real, en fracciones de una caja de ancho 1: para dibujar el esquema. */
export function esquemaPantallas(pantallas: Pantalla[]): { cajas: { id: string; x: number; y: number; w: number; h: number }[]; alto: number } {
  if (!pantallas.length) return { cajas: [], alto: 0 };
  const x0 = Math.min(...pantallas.map((p) => p.izquierda));
  const y0 = Math.min(...pantallas.map((p) => p.arriba));
  const x1 = Math.max(...pantallas.map((p) => p.izquierda + p.ancho));
  const y1 = Math.max(...pantallas.map((p) => p.arriba + p.alto));
  const escala = 1 / Math.max(1, x1 - x0);
  return {
    cajas: pantallas.map((p) => ({ id: p.id, x: (p.izquierda - x0) * escala, y: (p.arriba - y0) * escala, w: p.ancho * escala, h: p.alto * escala })),
    alto: (y1 - y0) * escala,
  };
}
