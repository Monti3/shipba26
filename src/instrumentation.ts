import type { Instrumentation } from "next";

/** Al arrancar el servidor: avisa fuerte si falta o está mal alguna variable de entorno. */
export async function register() {
  const { revisarEnvServidor } = await import("@/env/servidor");
  const r = revisarEnvServidor();
  if (!r.ok) {
    console.error(
      `\n[LiveGuide] Configuración inválida: las rutas /api/* van a responder 503 hasta corregirla.\n${r.problemas
        .map((p) => `  · ${p}`)
        .join("\n")}\n`,
    );
    return;
  }
  if (!r.env.LIVEGUIDE_SESSION_SECRET) {
    console.warn("[LiveGuide] Sin LIVEGUIDE_SESSION_SECRET: las rutas /api/* no piden token (siguen origen y tasa). Cargala en Vercel para endurecer.");
  }
  if (!r.env.OPENAI_API_KEY) {
    console.warn("[LiveGuide] Sin OPENAI_API_KEY: el motor solo funciona en modo Simulado.");
  }
}

/** Errores del servidor (rutas, render) como una línea JSON: se filtran por «"lg":"servidor"». */
export const onRequestError: Instrumentation.onRequestError = (err, pedido, contexto) => {
  const e = err as Error & { digest?: string };
  console.error(
    JSON.stringify({
      lg: "servidor",
      evento: "error",
      mensaje: e?.message ?? String(err),
      digest: e?.digest,
      metodo: pedido.method,
      ruta: pedido.path.split("?")[0],
      tipo: contexto.routeType,
      origen: contexto.routePath,
      pila: e?.stack?.split("\n").slice(0, 6).join("\n"),
    }),
  );
};
