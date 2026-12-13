"use client";

import { Reiniciar } from "@/design/icons";
import { pedirPortada, usePortada, type ReelParaPortada } from "@/lib/portadas";

/** Miniatura del reel: la portada generada si ya está; si no, el cuadro del video. */
export function MiniaturaReel({ id, url, miniatura }: { id: string; url: string; miniatura?: string | null }) {
  const p = usePortada(id);
  const src = p?.estado === "lista" ? p.url : p?.estado === "generando" ? p.anterior : null;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- blob: o Storage, sin optimizador
    return <img src={src} alt="" className={`h-full w-full object-cover ${p?.estado === "generando" ? "opacity-50" : ""}`} />;
  }
  if (miniatura) {
    // eslint-disable-next-line @next/next/no-img-element -- blob: local, sin optimizador
    return <img src={miniatura} alt="" className="h-full w-full object-cover opacity-80" />;
  }
  return <video src={`${url}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover opacity-80" />;
}

/** «Portada…» mientras se genera y el botón para rehacerla. Discreto: no compite con el reel. */
export function AccionPortada({ reel, codigo }: { reel: ReelParaPortada; codigo?: string | null }) {
  const p = usePortada(reel.id);
  const generando = p?.estado === "generando";
  return (
    <button
      type="button"
      disabled={generando}
      onClick={() => void pedirPortada(reel, { codigo, forzar: true })}
      title={p?.estado === "error" ? p.mensaje : undefined}
      aria-label={generando ? "Generando portada" : `Rehacer portada de «${reel.titulo}»`}
      className="dato mt-1.5 inline-flex items-center gap-1.5 text-tinta-3 transition-colors hover:text-tinta disabled:hover:text-tinta-3"
    >
      {generando ? (
        <>
          <span aria-hidden className="size-2.5 animate-spin rounded-full border border-dashed border-current" />
          Portada…
        </>
      ) : (
        <>
          <Reiniciar size={12} />
          {p?.estado === "error" ? "Sin portada · reintentar" : p?.estado === "lista" ? "Rehacer portada" : "Hacer portada"}
        </>
      )}
    </button>
  );
}
