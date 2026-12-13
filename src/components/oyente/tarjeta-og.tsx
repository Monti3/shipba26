import { ImageResponse } from "next/og";

export const TAMANO_OG = { width: 1200, height: 630 };

/**
 * Tarjeta para compartir (Open Graph): negro, la marca, un rótulo, el título grande y una línea de datos.
 * Misma identidad que la app: sin color, tipografía grande. (Satori: todo flex, estilos en línea.)
 */
export function tarjetaOg({ rotulo, titulo, pie }: { rotulo: string; titulo: string; pie: string }) {
  const largo = titulo.length;
  const cuerpo = largo > 70 ? 58 : largo > 40 ? 74 : 92;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#000", color: "#f4f4f4", padding: "64px 72px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <svg width="44" height="44" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9.5" fill="none" stroke="#f4f4f4" strokeWidth="1.5" strokeDasharray="2 2.6" />
              <circle cx="12" cy="12" r="4" fill="#f4f4f4" />
            </svg>
            <div style={{ fontSize: 34, letterSpacing: -0.6 }}>liveguide</div>
          </div>
          <div style={{ fontSize: 22, letterSpacing: 4, color: "#767676", textTransform: "uppercase" }}>{rotulo}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: cuerpo, lineHeight: 1.04, letterSpacing: -1.5, maxWidth: 1020 }}>{titulo.length > 110 ? `${titulo.slice(0, 108)}…` : titulo}</div>
          <div style={{ display: "flex", marginTop: 36, paddingTop: 28, borderTop: "1px solid rgba(255,255,255,0.24)", fontSize: 28, color: "#a0a0a0" }}>{pie}</div>
        </div>
      </div>
    ),
    TAMANO_OG,
  );
}
