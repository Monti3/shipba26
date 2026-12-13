import { z } from "zod";
import { PaletaSchema } from "./brief";
import type { EstadoLienzo, Slide } from "./slide";

/**
 * Archivo: lo que queda guardado de una charla (cuentas, LG-29). Es el contrato de datos de
 * docs/datos.md visto desde el dominio (camelCase); el adaptador de Supabase lo traduce a filas.
 * La charla en vivo sigue viajando por el canal (protocolo.ts): esto es lo que se revisa y publica.
 */

export const ESTADOS_CHARLA = ["en_vivo", "terminada", "publicada"] as const;
export const EstadoCharlaGuardadaSchema = z.enum(ESTADOS_CHARLA);
export type EstadoCharlaGuardada = z.infer<typeof EstadoCharlaGuardadaSchema>;

export const ESTADOS_REEL_GUARDADO = ["borrador", "aprobado", "publicado", "descartado"] as const;
export const EstadoReelGuardadoSchema = z.enum(ESTADOS_REEL_GUARDADO);
export type EstadoReelGuardado = z.infer<typeof EstadoReelGuardadoSchema>;

export const ROLES = ["speaker", "oyente"] as const;
export const RolSchema = z.enum(ROLES);
export type Rol = z.infer<typeof RolSchema>;

export const CharlaGuardadaSchema = z.object({
  id: z.string(),
  codigo: z.string(),
  speakerId: z.string().nullable(),
  titulo: z.string().nullable(),
  descripcion: z.string().nullable(),
  estado: EstadoCharlaGuardadaSchema,
  /** Fechas en ISO 8601. */
  empezoEn: z.string().nullable(),
  terminoEn: z.string().nullable(),
  duracionS: z.number().nullable(),
  publicadaEn: z.string().nullable(),
  portadaUrl: z.string().nullable(),
  /** Con qué colores se dibujan sus slides. Null = los del sistema. */
  paleta: PaletaSchema.nullable().catch(null),
  creadoEn: z.string(),
});
export type CharlaGuardada = z.infer<typeof CharlaGuardadaSchema>;

export const SlideGuardadaSchema = z.object({
  id: z.string(),
  charlaId: z.string(),
  orden: z.number(),
  titulo: z.string().nullable(),
  idea: z.string().nullable(),
  tipo: z.string().nullable(),
  tema: z.string().nullable(),
  /** Fragmentos (lo que va dentro de `#slide`): se dibujan con `documentoSlide`. */
  htmlBase: z.string().nullable(),
  /** La versión interactiva, solo si llegó a estar lista. */
  htmlRica: z.string().nullable(),
  /** Tiempo de charla (ms desde el inicio) en que nació la slide. */
  tMs: z.number().nullable(),
});
export type SlideGuardada = z.infer<typeof SlideGuardadaSchema>;

export const ReelGuardadoSchema = z.object({
  id: z.string(),
  charlaId: z.string(),
  orden: z.number(),
  titulo: z.string().nullable(),
  videoUrl: z.string().nullable(),
  miniaturaUrl: z.string().nullable(),
  formato: z.string(),
  duracionS: z.coerce.number().nullable(),
  estado: EstadoReelGuardadoSchema,
  tInicioMs: z.number().nullable(),
  tFinMs: z.number().nullable(),
  publicadoEn: z.string().nullable(),
});
export type ReelGuardado = z.infer<typeof ReelGuardadoSchema>;

/** Una charla entera, como la ve su dueño al revisarla. */
export type CharlaCompleta = { charla: CharlaGuardada; slides: SlideGuardada[]; reels: ReelGuardado[] };

/** Renglón de «Mis charlas». */
export type ResumenDeCharla = CharlaGuardada & { slides: number; reels: number; reelsPublicados: number };

/* ------------------------------ reglas ------------------------------ */

/** Dominio de las cuentas que se crean solo con «usuario» (sin mail). */
export const DOMINIO_USUARIOS = "liveguide.test";

/**
 * Lo que la persona escribe para ingresar puede ser su mail o solo su usuario:
 * «speackertest» → «speackertest@liveguide.test». Supabase Auth siempre recibe un mail.
 */
export function mailDeCuenta(texto: string): string {
  const limpio = texto.trim().toLowerCase();
  return !limpio || limpio.includes("@") ? limpio : `${limpio.replace(/\s+/g, "")}@${DOMINIO_USUARIOS}`;
}

/** UUID v4 a partir del puerto `azar` (16 enteros): las filas nacen con id en el navegador. */
export function nuevoId(azar: (cuantos: number) => ArrayLike<number>): string {
  const n = azar(16);
  const b = Array.from({ length: 16 }, (_, i) => n[i] & 0xff);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const extensionDeVideo = (tipo: string) => (tipo.includes("mp4") ? "mp4" : "webm");

/** Dónde vive el video de un reel en el bucket `clips`: `<charla_id>/<reel_id>.(mp4|webm)`. */
export const rutaDeClip = (charlaId: string, reelId: string, tipo: string) => `${charlaId}/${reelId}.${extensionDeVideo(tipo)}`;
export const rutaDeMiniatura = (charlaId: string, reelId: string) => `${charlaId}/${reelId}.jpg`;

/** Link público de una charla. Es el mismo del vivo: quien lo tenía guardado sigue llegando. */
export const linkPublico = (origen: string, codigo: string) => `${origen.replace(/\/$/, "")}/s/${codigo}`;

/** Título con el que nace la charla: lo que el speaker dijo que iba a contar, recortado. */
export function tituloInicial(contexto: string): string | null {
  const limpio = contexto.replace(/\s+/g, " ").trim();
  if (!limpio) return null;
  const frase = limpio.split(/(?<=[.!?])\s/)[0].replace(/[.\s]+$/, "");
  const corto = frase.length > 80 ? `${frase.slice(0, 79).replace(/\s+\S*$/, "")}…` : frase;
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}

/** Cómo se muestra una charla que todavía no tiene título. */
export const tituloDe = (c: Pick<CharlaGuardada, "titulo" | "codigo">) => c.titulo?.trim() || `Charla ${c.codigo}`;

/**
 * Huella de una slide: cambia cuando hay algo nuevo que guardar (la base creció o la interactiva
 * quedó lista). Mientras la interactiva se genera o se prueba, no se guarda nada.
 */
export const huellaDeSlide = (s: Slide) => `${s.versionBase}:${s.rica.estado === "lista" ? s.rica.version : 0}`;

/** Qué slides del tablero cambiaron desde lo último que se guardó. */
export function slidesPorGuardar(guardadas: Readonly<Record<string, string>>, lienzo: EstadoLienzo): { slide: Slide; orden: number }[] {
  const salida: { slide: Slide; orden: number }[] = [];
  lienzo.orden.forEach((id, orden) => {
    const slide = lienzo.slides[id];
    if (slide && guardadas[id] !== huellaDeSlide(slide)) salida.push({ slide, orden });
  });
  return salida;
}

/** Aprobar un reel: en una charla ya publicada sale al público en el acto. */
export const estadoAlAprobar = (charla: EstadoCharlaGuardada): EstadoReelGuardado => (charla === "publicada" ? "publicado" : "aprobado");

/** El botón de cada reel va y vuelve: aprobar ↔ quitar, descartar ↔ recuperar. */
export function alternarReel(actual: EstadoReelGuardado, accion: "aprobar" | "descartar", charla: EstadoCharlaGuardada): EstadoReelGuardado {
  if (accion === "aprobar") return actual === "aprobado" || actual === "publicado" ? "borrador" : estadoAlAprobar(charla);
  return actual === "descartado" ? "borrador" : "descartado";
}

export type Revision = { total: number; aprobados: number; publicados: number; descartados: number; sinRevisar: number };

export function revisionDe(reels: readonly Pick<ReelGuardado, "estado">[]): Revision {
  const contar = (e: EstadoReelGuardado) => reels.filter((r) => r.estado === e).length;
  return { total: reels.length, aprobados: contar("aprobado"), publicados: contar("publicado"), descartados: contar("descartado"), sinRevisar: contar("borrador") };
}

/**
 * ¿Se puede publicar? Una charla en vivo no (todavía cambia); una vacía tampoco.
 * Sin reels aprobados sí se puede: salen solo las slides, y el motivo lo avisa.
 */
export function chequearPublicacion(c: Pick<CharlaCompleta, "charla" | "slides" | "reels">): { puede: boolean; motivo: string | null } {
  const r = revisionDe(c.reels);
  if (c.charla.estado === "en_vivo") return { puede: false, motivo: "La charla sigue en vivo. Terminala para publicarla." };
  if (c.slides.length === 0 && r.aprobados + r.publicados === 0) return { puede: false, motivo: "No hay nada para publicar: la charla no dejó slides ni reels aprobados." };
  if (c.charla.estado === "publicada") return { puede: r.aprobados > 0, motivo: null };
  if (r.total > 0 && r.aprobados === 0) return { puede: true, motivo: "Sin reels aprobados se publican solo las slides." };
  return { puede: true, motivo: null };
}
