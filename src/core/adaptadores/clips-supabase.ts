import { BUCKET_CLIPS, supabase } from "@/lib/publico";
import type { AlmacenDeClips } from "../puertos";

/** Reels en el bucket público de Supabase Storage. */
export function crearClipsSupabase(): AlmacenDeClips {
  return {
    async subir({ codigo, id, tipo, video }) {
      const sb = supabase();
      if (!sb) return null;
      const ext = tipo.includes("mp4") ? "mp4" : "webm";
      const ruta = `${codigo}/${id}-${Date.now()}.${ext}`;
      const { error } = await sb.storage.from(BUCKET_CLIPS).upload(ruta, video, { contentType: tipo.split(";")[0], upsert: true });
      if (error) return null;
      return sb.storage.from(BUCKET_CLIPS).getPublicUrl(ruta).data.publicUrl;
    },
  };
}
