import type { Brief } from "./brief";
import { limpiarFragmento } from "./documento";
import type { Slide } from "./lienzo";
import type { Modo } from "./director";
import { RICA_SIMULADA } from "./simulado";

/**
 * Pide el código vivo de la slide rica. Va avisando el texto parcial (para
 * mostrar el código escribiéndose) y devuelve el fragmento final limpio.
 */
export async function generarRica(
  slide: Slide,
  brief: Brief,
  modo: Modo,
  reintento: { error: string; codigo: string | null } | null,
  alParcial: (texto: string) => void,
  signal: AbortSignal,
): Promise<{ html: string; ms: number }> {
  const t0 = performance.now();
  if (modo === "simulado") {
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, 120));
      alParcial(RICA_SIMULADA.slice(0, Math.round((RICA_SIMULADA.length * i) / 10)));
    }
    return { html: RICA_SIMULADA, ms: Math.round(performance.now() - t0) };
  }

  const res = await fetch("/api/artista", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      brief,
      titulo: slide.titulo,
      idea: slide.idea,
      visualIdea: slide.rica.visualIdea || slide.idea || slide.titulo,
      transcripcion: slide.transcripcion,
      errorAnterior: reintento?.error ?? null,
      codigoAnterior: reintento?.codigo ?? null,
      proveedor: modo,
    }),
  });
  if (!res.ok || !res.body) {
    const datos = await res.json().catch(() => ({}));
    throw new Error(datos.error ?? `HTTP ${res.status}`);
  }

  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let texto = "";
  while (true) {
    const { value, done } = await lector.read();
    if (done) break;
    texto += value;
    alParcial(texto);
  }
  const html = limpiarFragmento(texto);
  if (!html) throw new Error("La IA no devolvió código");
  return { html, ms: Math.round(performance.now() - t0) };
}
