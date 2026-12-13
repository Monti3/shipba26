import { z } from "zod";
import { PaletaSchema } from "./brief";
import { EstadoCharlaSchema, ReelPublicoSchema, SlidePublicaSchema, SubtituloSchema } from "./protocolo";
import { EstadoRicaSchema } from "./slide";
import { FotoVisual } from "./visual";

/**
 * Enlace en vivo estudio ↔ celulares (protocolo v2). Reemplaza al v1 de `protocolo.ts`
 * («lienzo» entero en cada cambio) por mensajes chicos:
 *
 * - Los cambios de la charla viajan NUMERADOS (`n`, +1 por mensaje): el celular descarta
 *   repetidos y, si ve un salto, pide la foto.
 * - El código de la slide interactiva viaja por DELTAS (`codigo`: desde qué carácter y qué texto),
 *   mientras el artista escribe. Cada delta se ubica solo, así que no lleva `n`: si falta un tramo
 *   el celular pide exactamente desde dónde le falta.
 * - Subtítulos, latidos y pongs son volátiles: perder uno no importa.
 * - La `foto` es liviana (sin código): el que entra tarde pide después el código que necesita.
 * - Con la escena viva (/vivo?escena=1) el mundo 3D/SVG (`FotoVisual`, unos cientos de bytes)
 *   viaja numerado en `visual` y entero dentro de la `foto`. Sin escena no se manda nada.
 *
 * Todo mensaje del estudio lleva el sobre: `v` (versión), `e` (época: cambia si el estudio se
 * recarga) y `t` (reloj del estudio cuando PASÓ lo que cuenta, para medir latencia).
 *
 * En el cable son dos eventos de broadcast: `lg` (estudio → público) y `lgp` (público → estudio).
 * Los clientes v1 no los escuchan, así que no se confunden.
 */
export const VERSION_ENLACE = 2;
export const EVENTO_ESTUDIO = "lg";
export const EVENTO_PUBLICO = "lgp";

/** Tramo máximo de código por mensaje (caracteres). Muy por debajo del límite de broadcast. */
export const TRAMO_CODIGO = 6000;

/** Slide sin el código: de la rica viaja solo en qué anda y cuánto código tiene. */
export const SlideLigeraSchema = SlidePublicaSchema.omit({ rica: true }).extend({
  rica: z.object({ estado: EstadoRicaSchema, version: z.number(), largo: z.number() }),
  /** Lo que la charla sumó sobre la interactiva: desde qué punto, y las piezas 3D que lo dibujan. */
  sumas: z.object({ desde: z.number(), piezas: z.array(z.object({ id: z.string(), codigo: z.string() })) }).optional(),
});
export type SlideLigera = z.infer<typeof SlideLigeraSchema>;

const sobre = { v: z.number(), e: z.string(), t: z.number() };
const n = z.number().int().nonnegative();
const tablero = { orden: z.array(z.string()), actual: z.string().nullable() };

export const MensajeEstudioSchema = z.discriminatedUnion("k", [
  /** Foto completa (sin código). `n` es el último número emitido. */
  z.object({
    k: z.literal("foto"),
    ...sobre,
    n,
    estado: EstadoCharlaSchema,
    ...tablero,
    paleta: PaletaSchema.nullable(),
    slides: z.array(SlideLigeraSchema),
    reels: z.array(ReelPublicoSchema),
    sub: SubtituloSchema,
    /** Mundo de la escena viva; ausente o null si la charla no usa escena. */
    visual: FotoVisual.nullable().optional(),
  }),
  z.object({ k: z.literal("estado"), ...sobre, n, estado: EstadoCharlaSchema }),
  /** Slide nueva o base cambiada. Trae el orden y la actual para no depender de otro mensaje. */
  z.object({ k: z.literal("slide"), ...sobre, n, slide: SlideLigeraSchema, ...tablero }),
  /** Cambió solo el orden, la actual o la paleta. */
  z.object({ k: z.literal("tablero"), ...sobre, n, ...tablero, paleta: PaletaSchema.nullable() }),
  /** La interactiva cambió de estado. `largo`: cuánto código tiene que tener el celular. */
  z.object({ k: z.literal("rica"), ...sobre, n, id: z.string(), version: z.number(), estado: EstadoRicaSchema, largo: z.number() }),
  z.object({ k: z.literal("reel"), ...sobre, n, reel: ReelPublicoSchema }),
  /** El mundo de la escena viva cambió (o se apagó: null). */
  z.object({ k: z.literal("visual"), ...sobre, n, visual: FotoVisual.nullable() }),
  /** Tramo de código: reemplaza desde `desde` en adelante. */
  z.object({ k: z.literal("codigo"), ...sobre, id: z.string(), version: z.number(), desde: z.number().int().nonnegative(), texto: z.string() }),
  z.object({ k: z.literal("sub"), ...sobre, sub: SubtituloSchema }),
  /** «Sigo acá, voy por el n»: detecta mensajes perdidos aunque no pase nada más. */
  z.object({ k: z.literal("latido"), ...sobre, n, vivo: z.boolean() }),
  /** Respuesta a un ping: `t` es el reloj del estudio al contestar. */
  z.object({ k: z.literal("pong"), ...sobre, id: z.string(), t0: z.number() }),
]);
export type MensajeEstudio = z.infer<typeof MensajeEstudioSchema>;
/** Un mensaje sin el sobre: lo que arma la lógica pura; el sobre se pone al enviar. */
export type CuerpoEstudio = MensajeEstudio extends infer M ? (M extends unknown ? Omit<M, "v" | "e" | "t"> : never) : never;

export const MensajePublicoSchema = z.discriminatedUnion("k", [
  /** «Entré (o me perdí algo): mandame la foto». `desde`: último `n` que tengo. */
  z.object({ k: z.literal("hola"), v: z.number(), id: z.string(), desde: z.number() }),
  /** «Me falta código de esta slide desde el carácter `desde`». */
  z.object({ k: z.literal("pedir"), v: z.number(), id: z.string(), rica: z.string(), version: z.number(), desde: z.number().int().nonnegative() }),
  /** Para estimar el desfase de relojes (y así la latencia real). */
  z.object({ k: z.literal("ping"), v: z.number(), id: z.string(), t0: z.number() }),
]);
export type MensajePublico = z.infer<typeof MensajePublicoSchema>;
export type CuerpoPublico = MensajePublico extends infer M ? (M extends unknown ? Omit<M, "v"> : never) : never;

export type Leido<T> = { ok: true; mensaje: T } | { ok: false; motivo: "invalido" | "version"; detalle?: string };

function leer<T>(esquema: z.ZodType<T>, payload: unknown): Leido<T> {
  const v = (payload as { v?: unknown } | null)?.v;
  if (typeof v === "number" && v > VERSION_ENLACE) return { ok: false, motivo: "version", detalle: `v${v}` };
  const r = esquema.safeParse(payload);
  return r.success ? { ok: true, mensaje: r.data } : { ok: false, motivo: "invalido", detalle: r.error.message };
}

/** Payload del cable → mensaje validado. Nunca tira. */
export const leerMensajeEstudio = (payload: unknown) => leer(MensajeEstudioSchema, payload);
export const leerMensajePublico = (payload: unknown) => leer(MensajePublicoSchema, payload);

export const ensobrar = (cuerpo: CuerpoEstudio, epoca: string, t: number): MensajeEstudio =>
  ({ ...cuerpo, v: VERSION_ENLACE, e: epoca, t }) as MensajeEstudio;
export const firmar = (cuerpo: CuerpoPublico): MensajePublico => ({ ...cuerpo, v: VERSION_ENLACE }) as MensajePublico;
