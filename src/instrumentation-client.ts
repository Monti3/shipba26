import { iniciarRegistro, registrar } from "@/observabilidad/registro";

// Corre antes de que la app sea interactiva: errores y latencias del navegador
// (ver src/observabilidad/registro.ts).
try {
  iniciarRegistro();
} catch {
  // El registro nunca puede romper la app.
}

export function onRouterTransitionStart(url: string, tipo: "push" | "replace" | "traverse") {
  try {
    registrar({ tipo: "nav", nombre: `${tipo} ${url.split("?")[0]}` });
  } catch {}
}
