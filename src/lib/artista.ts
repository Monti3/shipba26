import type { Brief } from "./brief";
import { limpiarFragmento } from "./documento";
import type { Slide } from "./lienzo";
import type { Modo } from "./director";
import { metricas, type MetricaSlide } from "./metricas";
import { errorDeSintaxis, limpiarPieza } from "./piezas";
import { piezaSimulada, RICA_SIMULADA } from "./simulado";

/** Última línea del stream de /api/artista: métricas del servidor en un comentario HTML. */
const MARCA_METRICAS = "<!--lg:m ";

function separarMetricas(texto: string): { codigo: string; servidor: Partial<MetricaSlide> } {
  const i = texto.lastIndexOf(MARCA_METRICAS);
  if (i < 0) return { codigo: texto, servidor: {} };
  const codigo = texto.slice(0, i);
  try {
    const m = JSON.parse(texto.slice(i + MARCA_METRICAS.length).replace(/-->\s*$/, ""));
    return {
      codigo,
      servidor: {
        proveedor: m.proveedor ?? null,
        modelo: m.modelo ?? null,
        rapido: m.rapido ?? null,
        cacheLeidos: m.uso?.cacheLeidos ?? null,
        tokensSalida: m.uso?.salida ?? null,
        servidorPrimerEventoMs: m.primerEventoMs ?? null,
        servidorPrimerTextoMs: m.primerTextoMs ?? null,
      },
    };
  } catch {
    return { codigo, servidor: {} };
  }
}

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
  metricas.pedida(slide.id, slide.titulo, Boolean(reintento));
  if (modo === "simulado") {
    // Llega de a poco, como el streaming real, para probar el dibujo progresivo sin IA.
    const PASOS = 24;
    for (let i = 1; i <= PASOS; i++) {
      await new Promise((r) => setTimeout(r, 110));
      if (signal.aborted) throw new Error("cancelado");
      if (i === 1) metricas.primerToken(slide.id);
      alParcial(RICA_SIMULADA.slice(0, Math.round((RICA_SIMULADA.length * i) / PASOS)));
    }
    metricas.codigo(slide.id, { proveedor: "simulado" });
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
    if (!texto && value) metricas.primerToken(slide.id);
    texto += value;
    // La línea de métricas llega al final: no se muestra como código.
    const marca = texto.lastIndexOf(MARCA_METRICAS);
    alParcial(marca < 0 ? texto : texto.slice(0, marca));
  }
  const { codigo, servidor } = separarMetricas(texto);
  metricas.codigo(slide.id, {
    proveedor: res.headers.get("X-Proveedor"),
    modelo: res.headers.get("X-Modelo"),
    ...servidor,
  });
  const html = limpiarFragmento(codigo);
  if (!html) throw new Error("La IA no devolvió código");
  return { html, ms: Math.round(performance.now() - t0) };
}

/** Pide solo la pieza que falta para dibujar `puntos` dentro de la escena que ya está en pantalla. */
export async function generarPieza(
  slide: Slide,
  puntos: string[],
  brief: Brief,
  modo: Modo,
  signal: AbortSignal,
): Promise<string> {
  if (modo === "simulado") {
    await new Promise((r) => setTimeout(r, 1500));
    if (signal.aborted) throw new Error("cancelado");
    return piezaSimulada(puntos[0], slide.rica.piezas?.length ?? 0);
  }
  const anteriores = (slide.rica.piezas ?? []).filter((p) => p.estado === "lista").map((p) => p.codigo);
  const res = await fetch("/api/artista", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      brief,
      titulo: slide.titulo,
      idea: slide.idea,
      visualIdea: puntos.join(" · "),
      transcripcion: slide.transcripcion,
      errorAnterior: null,
      codigoAnterior: [slide.rica.html, ...anteriores].join("\n// pieza que se sumó después:\n"),
      sumar: puntos,
      proveedor: modo,
    }),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const codigo = limpiarPieza(separarMetricas(texto).codigo);
  if (!codigo) throw new Error("La IA no devolvió la pieza");
  const error = errorDeSintaxis(codigo);
  if (error) throw new Error(error);
  return codigo;
}
