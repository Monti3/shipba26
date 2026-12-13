import type { Charla, Portada } from "./tipos-lectura";

/** Portada de una charla: la imagen cargada; si no, el primer cuadro de su primer reel; si no, su primera slide. */
export function portadaDe(
  charla: Pick<Charla, "portada_url">,
  reels: { orden: number; video_url: string; miniatura_url: string | null }[],
  slides: { orden: number; titulo: string; tema: string }[],
): Portada {
  if (charla.portada_url) return { tipo: "imagen", url: charla.portada_url };
  const reel = [...reels].sort((a, b) => a.orden - b.orden)[0];
  if (reel) return reel.miniatura_url ? { tipo: "imagen", url: reel.miniatura_url } : { tipo: "video", url: reel.video_url, miniatura: null };
  const slide = [...slides].sort((a, b) => a.orden - b.orden)[0];
  if (slide) return { tipo: "slide", titulo: slide.titulo, tema: slide.tema };
  return null;
}
