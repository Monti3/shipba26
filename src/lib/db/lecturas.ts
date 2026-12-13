import type { z } from "zod";
import { clienteLectura } from "./cliente-lectura";
import { charlaDemo, charlasDemo, esIdDemo, modoDemo, reelDemo, reelsDemo, type ModoDemo } from "./demo";
import { portadaDe } from "./portada";
import {
  CharlaFila,
  PerfilFila,
  ReelFila,
  SlideFila,
  type Charla,
  type CharlaCompleta,
  type CharlaResumen,
  type Lista,
  type Origen,
  type Pagina,
  type Perfil,
  type ReelDelFeed,
  type ReelPublicado,
} from "./tipos-lectura";

/**
 * Lecturas de lo publicado para la app del oyente (feed de reels, charlas, una charla).
 *
 * Funcionan igual en el servidor y en el navegador: solo leen, con la clave anónima, lo que
 * RLS deja ver. No usan joins de PostgREST (no dependen de cómo se llamen las claves foráneas):
 * cada lectura trae sus filas y arma las relaciones acá.
 *
 * Modo demo (`./demo.ts`): si la base falla (las tablas todavía no existen) o no hay nada
 * publicado, se devuelven los ejemplos locales y el resultado lo dice en `origen`.
 */

/* ------------------------------ cliente ------------------------------ */

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };

/** Lo mínimo del constructor de consultas de Supabase que usan estas lecturas. */
export interface Consulta extends PromiseLike<Respuesta> {
  select(columnas: string): Consulta;
  eq(columna: string, valor: string): Consulta;
  in(columna: string, valores: readonly string[]): Consulta;
  order(columna: string, opciones?: { ascending?: boolean }): Consulta;
  range(desde: number, hasta: number): Consulta;
}
export interface ClienteLectura {
  from(tabla: string): Consulta;
}

export type Fuente = { cliente: ClienteLectura | null; demo: ModoDemo };

export function fuentePorDefecto(): Fuente {
  return { cliente: clienteLectura() as unknown as ClienteLectura | null, demo: modoDemo() };
}

const ESPERA_MS = 6_000;

class ErrorLectura extends Error {}

/** Corre la consulta con tope de tiempo y valida fila por fila (la que no cumple el contrato se descarta). */
async function filas<T>(consulta: Consulta, esquema: z.ZodType<T>): Promise<T[]> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new ErrorLectura("la base no respondió a tiempo")), ESPERA_MS);
  });
  try {
    const { data, error } = await Promise.race([Promise.resolve(consulta), tope]);
    if (error) throw new ErrorLectura(error.message);
    if (!Array.isArray(data)) return [];
    const validas: T[] = [];
    for (const fila of data) {
      const r = esquema.safeParse(fila);
      if (r.success) validas.push(r.data);
    }
    return validas;
  } finally {
    clearTimeout(reloj);
  }
}

const unicos = (ids: (string | null)[]) => [...new Set(ids.filter((x): x is string => Boolean(x)))];

async function perfilesPorId(c: ClienteLectura, ids: string[]): Promise<Map<string, Perfil>> {
  if (!ids.length) return new Map();
  const lista = await filas(c.from("perfiles").select(COLS_PERFIL).in("id", ids), PerfilFila);
  return new Map(lista.map((p) => [p.id, p]));
}

async function charlasPublicadasPorId(c: ClienteLectura, ids: string[]): Promise<Map<string, Charla>> {
  if (!ids.length) return new Map();
  const lista = await filas(c.from("charlas").select(COLS_CHARLA).in("id", ids).eq("estado", "publicada"), CharlaFila);
  return new Map(lista.map((x) => [x.id, x]));
}

const COLS_PERFIL = "id,nombre,rol,avatar_url";
const COLS_CHARLA = "id,codigo,speaker_id,titulo,descripcion,estado,empezo_en,termino_en,duracion_s,publicada_en,portada_url,creado_en";
const COLS_SLIDE = "id,charla_id,orden,titulo,idea,tipo,tema,html_base,html_rica,t_ms";
const COLS_REEL = "id,charla_id,orden,titulo,video_url,miniatura_url,formato,duracion_s,estado,t_inicio_ms,t_fin_ms,creado_en,publicado_en";

const SlideDePortada = SlideFila.pick({ charla_id: true, orden: true, titulo: true, tema: true });
const ReelDePortada = ReelFila.pick({ charla_id: true, orden: true, video_url: true, miniatura_url: true });

async function conSuCharla(c: ClienteLectura, reels: ReelPublicado[]): Promise<ReelDelFeed[]> {
  const charlas = await charlasPublicadasPorId(c, unicos(reels.map((r) => r.charla_id)));
  const perfiles = await perfilesPorId(c, unicos([...charlas.values()].map((x) => x.speaker_id)));
  const feed: ReelDelFeed[] = [];
  for (const r of reels) {
    const charla = charlas.get(r.charla_id);
    // Un reel de una charla que no está publicada no sale.
    if (!charla) continue;
    feed.push({ ...r, charla: { id: charla.id, titulo: charla.titulo }, speaker: (charla.speaker_id && perfiles.get(charla.speaker_id)) || null });
  }
  return feed;
}

/* ------------------------------ lecturas ------------------------------ */

export const REELS_POR_PAGINA = 8;

/**
 * Reels publicados, del más nuevo al más viejo, de a páginas.
 * `desde` es el `siguiente` de la página anterior; `origen` es el de la primera página
 * (así una vez que el feed arrancó con ejemplos, sigue con ejemplos).
 */
export async function reelsPublicados(
  { desde = 0, cantidad = REELS_POR_PAGINA, origen }: { desde?: number; cantidad?: number; origen?: Origen } = {},
  fuente: Fuente = fuentePorDefecto(),
): Promise<Pagina<ReelDelFeed>> {
  const deDemo = (): Pagina<ReelDelFeed> => {
    const todos = reelsDemo();
    return { items: todos.slice(desde, desde + cantidad), siguiente: desde + cantidad < todos.length ? desde + cantidad : null, origen: "demo" };
  };
  const vacia: Pagina<ReelDelFeed> = { items: [], siguiente: null, origen: "supabase" };
  const c = fuente.cliente;

  if (fuente.demo === "siempre" || (origen === "demo" && fuente.demo !== "nunca")) return deDemo();
  if (!c) return fuente.demo === "auto" ? deDemo() : vacia;
  try {
    // Una de más para saber si hay otra página sin contar toda la tabla.
    const reels = await filas(
      c.from("reels").select(COLS_REEL).eq("estado", "publicado").order("publicado_en", { ascending: false }).range(desde, desde + cantidad),
      ReelFila,
    );
    const hayMas = reels.length > cantidad;
    const items = await conSuCharla(c, reels.slice(0, cantidad));
    if (!items.length && desde === 0 && fuente.demo === "auto") return deDemo();
    return { items, siguiente: hayMas ? desde + cantidad : null, origen: "supabase" };
  } catch {
    return fuente.demo === "auto" && origen !== "supabase" ? deDemo() : vacia;
  }
}

/** Un reel publicado por id (para abrir el feed en ese reel y para compartirlo). */
export async function reelPublicado(id: string, fuente: Fuente = fuentePorDefecto()): Promise<ReelDelFeed | null> {
  if (esIdDemo(id)) return fuente.demo === "nunca" ? null : reelDemo(id);
  const c = fuente.cliente;
  if (fuente.demo === "siempre" || !c) return null;
  try {
    const reels = await filas(c.from("reels").select(COLS_REEL).eq("id", id).eq("estado", "publicado"), ReelFila);
    return (await conSuCharla(c, reels))[0] ?? null;
  } catch {
    return null;
  }
}

/** Charlas publicadas, de la más nueva a la más vieja, con speaker, portada y cuántas slides y reels tienen. */
export async function charlasPublicadas(
  { cantidad = 60 }: { cantidad?: number } = {},
  fuente: Fuente = fuentePorDefecto(),
): Promise<Lista<CharlaResumen>> {
  const deDemo = (): Lista<CharlaResumen> => ({ items: charlasDemo().slice(0, cantidad), origen: "demo" });
  const vacia: Lista<CharlaResumen> = { items: [], origen: "supabase" };
  const c = fuente.cliente;

  if (fuente.demo === "siempre") return deDemo();
  if (!c) return fuente.demo === "auto" ? deDemo() : vacia;
  try {
    const charlas = await filas(
      c.from("charlas").select(COLS_CHARLA).eq("estado", "publicada").order("publicada_en", { ascending: false }).range(0, cantidad - 1),
      CharlaFila,
    );
    if (!charlas.length) return fuente.demo === "auto" ? deDemo() : vacia;
    const ids = charlas.map((x) => x.id);
    const [slides, reels, perfiles] = await Promise.all([
      filas(c.from("slides").select("charla_id,orden,titulo,tema").in("charla_id", ids), SlideDePortada),
      filas(c.from("reels").select("charla_id,orden,video_url,miniatura_url").in("charla_id", ids).eq("estado", "publicado"), ReelDePortada),
      perfilesPorId(c, unicos(charlas.map((x) => x.speaker_id))),
    ]);
    const items = charlas.map((charla): CharlaResumen => {
      const susSlides = slides.filter((s) => s.charla_id === charla.id);
      const susReels = reels.filter((r) => r.charla_id === charla.id);
      return {
        ...charla,
        speaker: (charla.speaker_id && perfiles.get(charla.speaker_id)) || null,
        cantidadSlides: susSlides.length,
        cantidadReels: susReels.length,
        portada: portadaDe(charla, susReels, susSlides),
      };
    });
    return { items, origen: "supabase" };
  } catch {
    return fuente.demo === "auto" ? deDemo() : vacia;
  }
}

/** Una charla publicada con sus slides en orden, sus reels publicados y quien la dio. `null` si no existe o no está publicada. */
export async function charla(id: string, fuente: Fuente = fuentePorDefecto()): Promise<CharlaCompleta | null> {
  if (esIdDemo(id)) return fuente.demo === "nunca" ? null : charlaDemo(id);
  const c = fuente.cliente;
  if (fuente.demo === "siempre" || !c) return null;
  try {
    const [fila] = await filas(c.from("charlas").select(COLS_CHARLA).eq("id", id).eq("estado", "publicada"), CharlaFila);
    if (!fila) return null;
    const [slides, reels, perfiles] = await Promise.all([
      filas(c.from("slides").select(COLS_SLIDE).eq("charla_id", id).order("orden", { ascending: true }), SlideFila),
      filas(c.from("reels").select(COLS_REEL).eq("charla_id", id).eq("estado", "publicado").order("orden", { ascending: true }), ReelFila),
      perfilesPorId(c, unicos([fila.speaker_id])),
    ]);
    return { ...fila, speaker: (fila.speaker_id && perfiles.get(fila.speaker_id)) || null, slides, reels };
  } catch {
    return null;
  }
}

/** Perfil público de quien dio una charla. */
export async function perfilSpeaker(id: string, fuente: Fuente = fuentePorDefecto()): Promise<Perfil | null> {
  if (esIdDemo(id)) return fuente.demo === "nunca" ? null : (charlasDemo().find((x) => x.speaker?.id === id)?.speaker ?? null);
  const c = fuente.cliente;
  if (fuente.demo === "siempre" || !c) return null;
  try {
    return (await perfilesPorId(c, [id])).get(id) ?? null;
  } catch {
    return null;
  }
}
