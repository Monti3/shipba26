/**
 * Saca un cuadro de un video (a ~0,6 s) como JPEG, para el póster del reel.
 * Null si el navegador no puede decodificarlo a tiempo: el reel queda sin miniatura.
 */
export function miniaturaDeVideo(video: Blob, anchoMax = 540, esperaMs = 4000): Promise<Blob | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(video);
    const el = document.createElement("video");
    let listo = false;
    const fin = (b: Blob | null) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
      resolve(b);
    };
    const reloj = setTimeout(() => fin(null), esperaMs);
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.onerror = () => fin(null);
    el.onloadeddata = () => {
      // Un tramo de MediaRecorder a veces no informa duración: se pide un cuadro temprano y listo.
      const destino = Number.isFinite(el.duration) && el.duration > 0 ? Math.min(0.6, el.duration / 2) : 0.6;
      try {
        el.currentTime = destino;
      } catch {
        fin(null);
      }
    };
    el.onseeked = () => {
      const w = el.videoWidth;
      const h = el.videoHeight;
      if (!w || !h) return fin(null);
      const escala = Math.min(1, anchoMax / w);
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(w * escala);
      lienzo.height = Math.round(h * escala);
      const ctx = lienzo.getContext("2d");
      if (!ctx) return fin(null);
      ctx.drawImage(el, 0, 0, lienzo.width, lienzo.height);
      lienzo.toBlob((b) => fin(b), "image/jpeg", 0.82);
    };
    el.src = url;
  });
}
