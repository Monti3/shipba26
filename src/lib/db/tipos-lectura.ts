import { z } from "zod";

/**
 * Contrato de lo publicado (tablas de Supabase, lectura pública por RLS).
 * Es lo que lee la app del oyente: feed de reels, lista de charlas y la charla con sus slides.
 * Las filas se validan al leer: una fila rota se descarta, no rompe la pantalla.
 */

const texto = z.string().nullish().transform((v) => v ?? "");
const opcional = z.string().nullish().transform((v) => v || null);
const entero = z.number().nullish().transform((v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0));

export const PerfilFila = z.object({
  id: z.string(),
  nombre: texto,
  rol: z.enum(["speaker", "oyente"]).catch("speaker"),
  avatar_url: opcional,
});
export type Perfil = z.infer<typeof PerfilFila>;

export const CharlaFila = z.object({
  id: z.string(),
  codigo: texto,
  speaker_id: opcional,
  titulo: texto,
  descripcion: texto,
  estado: z.enum(["en_vivo", "terminada", "publicada"]),
  empezo_en: opcional,
  termino_en: opcional,
  duracion_s: entero,
  publicada_en: opcional,
  portada_url: opcional,
  creado_en: opcional,
});
export type Charla = z.infer<typeof CharlaFila>;

export const SlideFila = z.object({
  id: z.string(),
  charla_id: z.string(),
  orden: entero,
  titulo: texto,
  idea: texto,
  tipo: texto,
  tema: texto,
  html_base: opcional,
  html_rica: opcional,
  t_ms: entero,
});
export type SlidePublicada = z.infer<typeof SlideFila>;

export const ReelFila = z.object({
  id: z.string(),
  charla_id: z.string(),
  orden: entero,
  titulo: texto,
  video_url: z.string().min(1),
  miniatura_url: opcional,
  formato: z.enum(["camara", "educativo"]).catch("camara"),
  duracion_s: entero,
  estado: z.enum(["borrador", "aprobado", "publicado", "descartado"]),
  t_inicio_ms: entero,
  t_fin_ms: entero,
  creado_en: opcional,
  publicado_en: opcional,
});
export type ReelPublicado = z.infer<typeof ReelFila>;

/* ----------------------------- vistas ----------------------------- */

/** De dónde salió lo que se muestra: la base real o los datos de ejemplo locales. */
export type Origen = "supabase" | "demo";

/** Un reel del feed: con lo justo de su charla y de quien la dio para el overlay. */
export type ReelDelFeed = ReelPublicado & {
  charla: { id: string; titulo: string };
  speaker: Perfil | null;
};

/** Portada de una charla: la imagen cargada, el primer cuadro de su primer reel o su primera slide. */
export type Portada =
  | { tipo: "imagen"; url: string }
  | { tipo: "video"; url: string; miniatura: string | null }
  | { tipo: "slide"; titulo: string; tema: string }
  | null;

export type CharlaResumen = Charla & {
  speaker: Perfil | null;
  cantidadSlides: number;
  cantidadReels: number;
  portada: Portada;
};

export type CharlaCompleta = Charla & {
  speaker: Perfil | null;
  slides: SlidePublicada[];
  reels: ReelPublicado[];
};

export type Pagina<T> = { items: T[]; siguiente: number | null; origen: Origen };
export type Lista<T> = { items: T[]; origen: Origen };
