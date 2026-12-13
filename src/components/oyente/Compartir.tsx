"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Compartir un link de LiveGuide: hoja nativa del sistema si existe (celular); si no, copia el link.
 * `ruta` es relativa al sitio; si es una función se resuelve al tocar (el feed comparte el reel que se ve).
 */
export function Compartir({
  ruta,
  titulo,
  texto,
  className,
  children,
  etiqueta = "Compartir",
}: {
  ruta: string | (() => string);
  titulo: string | (() => string);
  texto?: string;
  className?: string;
  children: (copiado: boolean) => ReactNode;
  etiqueta?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reloj.current), []);

  async function compartir() {
    const url = new URL(typeof ruta === "function" ? ruta() : ruta, window.location.origin).toString();
    const title = typeof titulo === "function" ? titulo() : titulo;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: texto, url });
        return;
      } catch (e) {
        // Cerró la hoja: no hay nada que avisar. Cualquier otro error cae a copiar.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Sin permiso de portapapeles (http, iframe): el método viejo.
      const campo = document.createElement("textarea");
      campo.value = url;
      campo.style.cssText = "position:fixed;opacity:0";
      document.body.append(campo);
      campo.select();
      document.execCommand("copy");
      campo.remove();
    }
    setCopiado(true);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setCopiado(false), 1800);
  }

  return (
    <button type="button" onClick={compartir} aria-label={etiqueta} className={className}>
      {children(copiado)}
      <span className="sr-only" aria-live="polite">
        {copiado ? "Link copiado" : ""}
      </span>
    </button>
  );
}
