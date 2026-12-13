"use client";

import { useEffect } from "react";
import { mensajeDe, registrar } from "@/observabilidad/registro";

/**
 * Último recurso: falló el layout raíz. Reemplaza todo el documento y no recibe los
 * estilos globales, por eso los colores de la identidad E van escritos acá.
 */
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    registrar({ tipo: "error", nombre: "pantalla:global", detalle: `${mensajeDe(error)}${digest ? ` [${digest}]` : ""}` });
  }, [error, digest]);

  const fuente = "Geologica, ui-sans-serif, system-ui, sans-serif";
  const mono = "'Martian Mono', ui-monospace, monospace";
  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "64px 24px",
          boxSizing: "border-box",
          background: "#05060a",
          color: "#f3f6f8",
          fontFamily: fuente,
          fontWeight: 300,
          colorScheme: "dark",
        }}
      >
        <main style={{ width: "100%", maxWidth: 560 }}>
          <p style={{ margin: 0, fontFamily: mono, fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", color: "#6b7484" }}>
            Algo falló
          </p>
          <h1 style={{ margin: "16px 0 0", fontSize: "clamp(36px, 6vw, 56px)", lineHeight: 0.95, fontWeight: 200, letterSpacing: "-0.04em" }}>
            LiveGuide se cayó.
          </h1>
          <p style={{ margin: "20px 0 0", fontSize: 17, lineHeight: 1.6, color: "#a3acba" }}>
            Ya quedó registrado. Probá de nuevo: casi siempre vuelve al segundo intento.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 36,
              height: 52,
              padding: "0 24px",
              border: 0,
              borderRadius: 999,
              background: "#f3f6f8",
              color: "#05060a",
              font: `500 16px ${fuente}`,
              cursor: "pointer",
            }}
          >
            Reintentar
          </button>
          {digest && (
            <p style={{ margin: "40px 0 0", fontFamily: mono, fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", color: "#6b7484" }}>
              Referencia {digest}
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
