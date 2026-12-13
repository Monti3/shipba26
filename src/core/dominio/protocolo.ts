import {FotoVisual} from "./visual";
import { z } from "zod";
import { PaletaSchema } from "./brief";
import { EstadoRicaSchema, SlideSchema, type EstadoLienzo } from "./slide";
import type { Paleta } from "./brief";

/**
 * Protocolo público: lo que el estudio le emite a los celulares por el canal `charla:<codigo>`.
 *
 * Versionado: cada mensaje lleva `v` dentro del payload.
 * - v0 (histórico): mismos nombres de evento y payload, sin `v`. Se sigue aceptando.
 * - v1: igual, más `v: 1`. Un cliente v0 ignora el campo extra, así que conviven.
 * Reglas para cambiar el protocolo:
 * - Agregar campos opcionales NO sube la versión (los clientes viejos los descartan).
 * - Quitar o cambiar el significado de un campo SÍ: subí VERSION_PROTOCOLO y aceptá las dos
 *   versiones en `deCable` hasta que no queden clientes viejos.
 */
export const VERSION_PROTOCOLO = 1;

export const canalDe = (codigo: string) => `charla:${codigo}`;

/** Lo justo de una slide para rearmarla en el celular (la rica solo si ya está lista). */
export const SlidePublicaSchema = SlideSchema.pick({
  id: true,
  tema: true,
  tipo: true,
  titulo: true,
  idea: true,
  puntos: true,
  dato: true,
  versionBase: true,
}).extend({
  rica: z.object({ estado: EstadoRicaSchema, html: z.string().nullable(), version: z.number() }),
});
export type SlidePublica = z.infer<typeof SlidePublicaSchema>;

export const LienzoPublicoSchema = z.object({
  visualV1:FotoVisual.optional().catch(undefined),
  orden: z.array(z.string()),
  actual: z.string().nullable(),
  paleta: PaletaSchema,
  slides: z.record(z.string(), SlidePublicaSchema),
});
export type LienzoPublico = z.infer<typeof LienzoPublicoSchema>;

export const ReelPublicoSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  url: z.string(),
  duracionMs: z.number(),
  texto: z.string(),
});
export type ReelPublico = z.infer<typeof ReelPublicoSchema>;

export const EstadoCharlaSchema = z.object({ vivo: z.boolean(), inicio: z.number().nullable() });
export type EstadoCharla = z.infer<typeof EstadoCharlaSchema>;

export const SubtituloSchema = z.object({ parcial: z.string(), final: z.string() });
export type Subtitulo = z.infer<typeof SubtituloSchema>;

/** Foto completa: lo que recibe el que entra tarde. */
export const InstantaneaSchema = z.object({
  estado: EstadoCharlaSchema,
  lienzo: LienzoPublicoSchema.nullable(),
  reels: z.array(ReelPublicoSchema).default([]),
  sub: SubtituloSchema.default({ parcial: "", final: "" }),
});
export type Instantanea = z.infer<typeof InstantaneaSchema>;

export const instantaneaVacia = (): Instantanea => ({
  estado: { vivo: false, inicio: null },
  lienzo: null,
  reels: [],
  sub: { parcial: "", final: "" },
});

/** Eventos del protocolo, ya validados. Es lo único que ve el resto del código. */
export type EventoPublico =
  | { tipo: "instantanea"; instantanea: Instantanea }
  | { tipo: "estado"; estado: EstadoCharla }
  | { tipo: "lienzo"; lienzo: LienzoPublico }
  | { tipo: "subtitulo"; subtitulo: Subtitulo }
  | { tipo: "reel"; reel: ReelPublico }
  /** Un celular recién llegado pide la foto completa. */
  | { tipo: "hola" };

export type TipoEventoPublico = EventoPublico["tipo"];

/** Nombre del evento en el cable (Supabase broadcast) para cada tipo. */
export const NOMBRE_EN_CABLE: Record<TipoEventoPublico, string> = {
  instantanea: "instantanea",
  estado: "estado",
  lienzo: "lienzo",
  subtitulo: "sub",
  reel: "reel",
  hola: "hola",
};
export const EVENTOS_EN_CABLE = Object.values(NOMBRE_EN_CABLE);

export type Mensaje = { event: string; payload: Record<string, unknown> };

/** Evento → mensaje del cable (v1). */
export function aCable(e: EventoPublico): Mensaje {
  const v = VERSION_PROTOCOLO;
  switch (e.tipo) {
    case "instantanea":
      return { event: "instantanea", payload: { ...e.instantanea, v } };
    case "estado":
      return { event: "estado", payload: { ...e.estado, v } };
    case "lienzo":
      return { event: "lienzo", payload: { ...e.lienzo, v } };
    case "subtitulo":
      return { event: "sub", payload: { ...e.subtitulo, v } };
    case "reel":
      return { event: "reel", payload: { ...e.reel, v } };
    case "hola":
      return { event: "hola", payload: { v } };
  }
}

export type Decodificado =
  | { ok: true; evento: EventoPublico; v: number }
  /** `version`: el emisor habla un protocolo más nuevo que este cliente (hay que recargar). */
  | { ok: false; motivo: "desconocido" | "invalido" | "version"; detalle?: string };

/** Mensaje del cable → evento validado. Nunca tira: lo que no entiende lo informa. */
export function deCable(event: string, payload: unknown): Decodificado {
  const crudo = (payload ?? {}) as { v?: unknown };
  const v = typeof crudo.v === "number" ? crudo.v : 0;
  if (v > VERSION_PROTOCOLO) return { ok: false, motivo: "version", detalle: `v${v}` };
  const leer = <T>(esquema: z.ZodType<T>, armar: (dato: T) => EventoPublico): Decodificado => {
    const r = esquema.safeParse(payload);
    return r.success ? { ok: true, evento: armar(r.data), v } : { ok: false, motivo: "invalido", detalle: r.error.message };
  };
  switch (event) {
    case "instantanea":
      return leer(InstantaneaSchema, (instantanea) => ({ tipo: "instantanea", instantanea }));
    case "estado":
      return leer(EstadoCharlaSchema, (estado) => ({ tipo: "estado", estado }));
    case "lienzo":
      return leer(LienzoPublicoSchema, (lienzo) => ({ tipo: "lienzo", lienzo }));
    case "sub":
      return leer(SubtituloSchema, (subtitulo) => ({ tipo: "subtitulo", subtitulo }));
    case "reel":
      return leer(ReelPublicoSchema, (reel) => ({ tipo: "reel", reel }));
    case "hola":
      return { ok: true, evento: { tipo: "hola" }, v };
    default:
      return { ok: false, motivo: "desconocido", detalle: event };
  }
}

/** Proyección del tablero del estudio a lo que viaja al público. */
export function lienzoPublico(l: EstadoLienzo, paleta: Paleta): LienzoPublico {
  const slides: Record<string, SlidePublica> = {};
  for (const id of l.orden) {
    const s = l.slides[id];
    if (!s) continue;
    slides[id] = {
      id: s.id,
      tema: s.tema,
      tipo: s.tipo,
      titulo: s.titulo,
      idea: s.idea,
      puntos: s.puntos,
      dato: s.dato,
      versionBase: s.versionBase,
      // El código de una slide que todavía no pasó la prueba no sale del estudio.
      rica: { estado: s.rica.estado, html: s.rica.estado === "lista" ? s.rica.html : null, version: s.rica.version },
    };
  }
  return { orden: l.orden, actual: l.actual, paleta, slides };
}
