"use client";

import { memo, useEffect, useMemo, useRef, type CSSProperties } from "react";
import type { Brief } from "@/lib/brief";
import { documentoSlide } from "@/lib/documento";

/**
 * La slide base en un iframe que NO se recarga cuando cambia el texto: el documento se arma una
 * sola vez por slide (y paleta/fuente) y cada versión nueva viaja por postMessage. Adentro,
 * src/lib/morfo.ts transforma la slide con transiciones (palabras que entran, boceto que crece).
 */
export const MarcoBase = memo(function MarcoBase({
  html,
  slideId,
  paleta,
  fuente,
  kitPublico = false,
  titulo,
  className,
  style,
}: {
  /** Fragmento de htmlBase() de la versión actual. */
  html: string;
  slideId: string;
  paleta: Brief["paleta"];
  /** Cambia cuando la tipografía quedó cargada (rearma el documento una vez). */
  fuente: boolean;
  kitPublico?: boolean;
  titulo: string;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ultimo = useRef(html);
  const llave = `${slideId}|${paleta.fondo}${paleta.texto}${paleta.acento}${paleta.acento2}|${fuente}|${kitPublico}`;
  // El documento se fija con el html del momento en que cambia la llave; después solo se morfea.
  const srcDoc = useMemo(
    () => documentoSlide(ultimo.current, paleta, `${slideId}:base`, false, { kitPublico, vivo: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [llave],
  );
  useEffect(() => {
    ultimo.current = html;
    ref.current?.contentWindow?.postMessage({ lgBase: true, html }, "*");
  }, [html]);

  return (
    <iframe
      ref={ref}
      title={titulo}
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      onLoad={() => ref.current?.contentWindow?.postMessage({ lgBase: true, html: ultimo.current }, "*")}
      className={className}
      style={style}
    />
  );
});
