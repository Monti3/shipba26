import {
  CharlaGuardadaSchema,
  ReelGuardadoSchema,
  SlideGuardadaSchema,
  type CharlaGuardada,
  type ReelGuardado,
  type SlideGuardada,
} from "../dominio/archivo";
import type { RepositorioDeCharlas } from "../puertos";
import { db } from "@/lib/db/cliente";
import { BUCKET_CLIPS, type Charla, type Reel, type ReelNuevo, type Slide, type SlideNueva } from "@/lib/db/tipos";

/**
 * Charlas guardadas en Postgres + Storage de Supabase (contrato: docs/datos.md).
 * Todo corre con la sesión de la cuenta: quién puede qué lo decide RLS, no este archivo.
 * Acá solo se traduce entre filas (snake_case) y el dominio (camelCase), validando lo que entra.
 */

const aCharla = (f: Charla): CharlaGuardada =>
  CharlaGuardadaSchema.parse({
    id: f.id,
    codigo: f.codigo,
    speakerId: f.speaker_id,
    titulo: f.titulo,
    descripcion: f.descripcion,
    estado: f.estado,
    empezoEn: f.empezo_en,
    terminoEn: f.termino_en,
    duracionS: f.duracion_s,
    publicadaEn: f.publicada_en,
    portadaUrl: f.portada_url,
    paleta: f.paleta ?? null,
    creadoEn: f.creado_en,
  });

const aSlide = (f: Slide): SlideGuardada =>
  SlideGuardadaSchema.parse({
    id: f.id,
    charlaId: f.charla_id,
    orden: f.orden,
    titulo: f.titulo,
    idea: f.idea,
    tipo: f.tipo,
    tema: f.tema,
    htmlBase: f.html_base,
    htmlRica: f.html_rica,
    tMs: f.t_ms,
  });

const aReel = (f: Reel): ReelGuardado =>
  ReelGuardadoSchema.parse({
    id: f.id,
    charlaId: f.charla_id,
    orden: f.orden,
    titulo: f.titulo,
    videoUrl: f.video_url,
    miniaturaUrl: f.miniatura_url,
    formato: f.formato,
    duracionS: f.duracion_s,
    estado: f.estado,
    tInicioMs: f.t_inicio_ms,
    tFinMs: f.t_fin_ms,
    publicadoEn: f.publicado_en,
  });

const filaDeSlide = (s: SlideGuardada): SlideNueva => ({
  id: s.id,
  charla_id: s.charlaId,
  orden: s.orden,
  titulo: s.titulo,
  idea: s.idea,
  tipo: s.tipo,
  tema: s.tema,
  html_base: s.htmlBase,
  html_rica: s.htmlRica,
  t_ms: s.tMs,
});

const filaDeReel = (r: ReelGuardado): ReelNuevo => ({
  id: r.id,
  charla_id: r.charlaId,
  orden: r.orden,
  titulo: r.titulo,
  video_url: r.videoUrl,
  miniatura_url: r.miniaturaUrl,
  formato: r.formato,
  duracion_s: r.duracionS,
  estado: r.estado,
  t_inicio_ms: r.tInicioMs,
  t_fin_ms: r.tFinMs,
  publicado_en: r.publicadoEn,
});

/** Los errores de PostgREST y Storage, en una línea para el speaker. */
function explicar(e: { message?: string; code?: string } | null, que: string): Error {
  const m = (e?.message ?? "").toLowerCase();
  if (e?.code === "23505" && m.includes("codigo")) return new Error("Ya hay una charla guardada con ese código de sala.");
  if (e?.code === "42501" || m.includes("row-level security") || m.includes("no es tuya")) return new Error(`No tenés permiso para ${que}. Ingresá con la cuenta dueña de la charla.`);
  if (e?.code === "42P01" || e?.code === "PGRST205" || m.includes("could not find the table")) return new Error("La base todavía no tiene las tablas de charlas (falta aplicar la migración).");
  if (m.includes("failed to fetch") || m.includes("network")) return new Error(`Sin conexión: no se pudo ${que}.`);
  return new Error(`No se pudo ${que}${e?.message ? ` (${e.message})` : ""}.`);
}

export function crearRepositorioSupabase(): RepositorioDeCharlas {
  const cliente = () => {
    const sb = db();
    if (!sb) throw new Error("Supabase está apagado: no hay dónde guardar la charla.");
    return sb;
  };
  /** Corre el pedido y convierte cualquier error (de red o de la base) en uno explicado. */
  async function pedir<T>(que: string, fn: () => PromiseLike<{ data: T; error: { message?: string; code?: string } | null }>): Promise<T> {
    let r: { data: T; error: { message?: string; code?: string } | null };
    try {
      r = await fn();
    } catch (e) {
      throw explicar({ message: (e as Error).message }, que);
    }
    if (r.error) throw explicar(r.error, que);
    return r.data;
  }

  return {
    async crear(c) {
      await pedir("guardar la charla", () =>
        cliente().from("charlas").insert({ id: c.id, codigo: c.codigo, speaker_id: c.speakerId, titulo: c.titulo, empezo_en: c.empezoEn, paleta: c.paleta, estado: "en_vivo" }),
      );
    },

    async guardarSlides(slides) {
      if (!slides.length) return;
      await pedir("guardar las slides", () => cliente().from("slides").upsert(slides.map(filaDeSlide), { onConflict: "id" }));
    },

    async subirClip(ruta, archivo, tipo) {
      const almacen = cliente().storage.from(BUCKET_CLIPS);
      await pedir("subir el video", () => almacen.upload(ruta, archivo, { contentType: tipo, upsert: false, cacheControl: "31536000" }));
      return almacen.getPublicUrl(ruta).data.publicUrl;
    },

    async guardarReel(reel) {
      await pedir("guardar el reel", () => cliente().from("reels").upsert(filaDeReel(reel), { onConflict: "id" }));
    },

    async cerrar(id, cierre) {
      await pedir("cerrar la charla", () =>
        // Solo si sigue en vivo: cerrar dos veces no pisa una charla ya publicada.
        cliente().from("charlas").update({ estado: "terminada", termino_en: cierre.terminoEn, duracion_s: cierre.duracionS }).eq("id", id).eq("estado", "en_vivo"),
      );
    },

    async listar() {
      const sb = cliente();
      const { data: sesion } = await sb.auth.getSession();
      const yo = sesion.session?.user.id;
      if (!yo) return [];
      const charlas = (await pedir("leer tus charlas", () => sb.from("charlas").select("*").eq("speaker_id", yo).order("creado_en", { ascending: false }))) ?? [];
      if (!charlas.length) return [];
      const ids = charlas.map((c) => c.id);
      const [slidesLeidas, reelsLeidos] = await Promise.all([
        pedir("leer tus charlas", () => sb.from("slides").select("charla_id").in("charla_id", ids)),
        pedir("leer tus charlas", () => sb.from("reels").select("charla_id, estado").in("charla_id", ids)),
      ]);
      const slides = slidesLeidas ?? [];
      const reels = reelsLeidos ?? [];
      return charlas.map((c) => ({
        ...aCharla(c),
        slides: slides.filter((s) => s.charla_id === c.id).length,
        reels: reels.filter((r) => r.charla_id === c.id && r.estado !== "descartado").length,
        reelsPublicados: reels.filter((r) => r.charla_id === c.id && r.estado === "publicado").length,
      }));
    },

    async leer(id) {
      const sb = cliente();
      const charla = await pedir("leer la charla", () => sb.from("charlas").select("*").eq("id", id).maybeSingle());
      if (!charla) return null;
      const [slides, reels] = await Promise.all([
        pedir("leer las slides", () => sb.from("slides").select("*").eq("charla_id", id).order("orden")),
        pedir("leer los reels", () => sb.from("reels").select("*").eq("charla_id", id).order("orden")),
      ]);
      return { charla: aCharla(charla), slides: (slides ?? []).map(aSlide), reels: (reels ?? []).map(aReel) };
    },

    async renombrar(id, titulo) {
      await pedir("cambiar el título", () => cliente().from("charlas").update({ titulo }).eq("id", id));
    },

    async marcarReel(id, estado) {
      const publicado_en = estado === "publicado" ? new Date().toISOString() : null;
      await pedir("actualizar el reel", () => cliente().from("reels").update({ estado, publicado_en }).eq("id", id));
    },

    async publicar(id) {
      const fila = await pedir("publicar la charla", () => cliente().rpc("publicar_charla", { charla: id }));
      if (!fila) throw explicar(null, "publicar la charla");
      return aCharla(fila);
    },

    async despublicar(id) {
      const fila = await pedir("despublicar la charla", () => cliente().rpc("despublicar_charla", { charla: id }));
      if (!fila) throw explicar(null, "despublicar la charla");
      return aCharla(fila);
    },

    async borrar(id) {
      const sb = cliente();
      // Primero los archivos (si falla, no queda una charla sin videos ni videos sin charla a la vista).
      const almacen = sb.storage.from(BUCKET_CLIPS);
      const { data: archivos } = await almacen.list(id, { limit: 1000 });
      if (archivos?.length) await almacen.remove(archivos.map((a) => `${id}/${a.name}`));
      await pedir("borrar la charla", () => sb.from("charlas").delete().eq("id", id));
    },
  };
}
