import { useSyncExternalStore } from "react";

/**
 * Métricas reales del tiempo real, medidas en el navegador (lo que ve el público).
 *
 * Cómo leerlas desde cualquier componente cliente:
 *   const m = useMetricas();
 *   m.director?.ms            → ms de la última lectura del director (ida y vuelta)
 *   m.slide?.primerTokenMs    → ms desde que se pidió la slide hasta el primer token del artista
 *   m.slide?.primerDibujoMs   → ms desde que se pidió hasta que la slide se empieza a dibujar
 *   m.slide?.listaMs          → ms desde que se pidió hasta la slide lista (código completo y verificado)
 *   m.slide?.ideaADibujoMs    → ms desde que se mandó la lectura que la disparó hasta el primer dibujo
 *   m.slide?.ideaAListaMs     → ídem hasta la slide lista
 * `m.slide` es la última slide interactiva pedida; `m.porSlide[id]` tiene todas.
 * Fuera de React: `leerMetricas()` y `suscribirMetricas(fn)`.
 */

export type MetricaDirector = {
  /** Ida y vuelta de /api/decidir vista desde el navegador. */
  ms: number;
  /** Tiempo del modelo dentro del servidor (sin red navegador↔servidor). */
  servidorMs: number | null;
  proveedor: string | null;
  modelo: string | null;
  /** Tokens del prompt leídos de caché (null si el proveedor no informa). */
  cacheLeidos: number | null;
  /** Cuánto llevaba hablando el speaker de «lo nuevo» cuando se mandó la lectura (tiempo de la charla). */
  esperaHablaMs: number;
};

export type MetricaSlide = {
  id: string;
  titulo: string;
  intentos: number;
  /** Lectura del director que disparó la slide. */
  directorMs: number | null;
  primerTokenMs: number | null;
  primerDibujoMs: number | null;
  /** Pedido → código completo recibido. */
  codigoMs: number | null;
  listaMs: number | null;
  ideaADibujoMs: number | null;
  ideaAListaMs: number | null;
  proveedor: string | null;
  modelo: string | null;
  /** Modo rápido de Opus activo en este pedido. */
  rapido: boolean | null;
  cacheLeidos: number | null;
  tokensSalida: number | null;
  /** Servidor: ms hasta el primer evento de la API y hasta el primer texto. */
  servidorPrimerEventoMs: number | null;
  servidorPrimerTextoMs: number | null;
};

export type Metricas = {
  director: MetricaDirector | null;
  /** Promedio de las últimas 20 lecturas. */
  directorPromedioMs: number | null;
  slide: MetricaSlide | null;
  porSlide: Record<string, MetricaSlide>;
};

const VACIO: Metricas = { director: null, directorPromedioMs: null, slide: null, porSlide: {} };

let estado: Metricas = VACIO;
const oyentes = new Set<() => void>();
const ultimasLecturas: number[] = [];
/** Relojes internos (performance.now) por slide: cuándo se mandó la lectura y cuándo se pidió la slide. */
const relojes = new Map<string, { lecturaT0: number | null; pedidaT0: number }>();
/** Lectura que se está aplicando ahora mismo: la slide que se pida en este instante nació de ella. */
let lecturaEnCurso: { t0: number; ms: number } | null = null;

function publicar(siguiente: Metricas) {
  estado = siguiente;
  oyentes.forEach((f) => f());
}

function cambiarSlide(id: string, cambio: Partial<MetricaSlide>) {
  const previa = estado.porSlide[id];
  if (!previa) return;
  const slide = { ...previa, ...cambio };
  publicar({
    ...estado,
    porSlide: { ...estado.porSlide, [id]: slide },
    slide: estado.slide?.id === id ? slide : estado.slide,
  });
}

const redondo = (n: number) => Math.round(n);

export const metricas = {
  reiniciar() {
    ultimasLecturas.length = 0;
    relojes.clear();
    lecturaEnCurso = null;
    publicar(VACIO);
  },

  /** Director: una lectura volvió. `aplicar` corre con la lectura marcada como origen de lo que dispare. */
  lectura(t0: number, m: MetricaDirector, aplicar: () => void) {
    ultimasLecturas.push(m.ms);
    if (ultimasLecturas.length > 20) ultimasLecturas.shift();
    publicar({
      ...estado,
      director: m,
      directorPromedioMs: redondo(ultimasLecturas.reduce((a, b) => a + b, 0) / ultimasLecturas.length),
    });
    lecturaEnCurso = { t0, ms: m.ms };
    try {
      aplicar();
    } finally {
      lecturaEnCurso = null;
    }
  },

  /** Artista: se pidió (o se reintenta) la slide interactiva. */
  pedida(id: string, titulo: string, reintento: boolean) {
    const ahora = performance.now();
    const previa = estado.porSlide[id];
    const origen = reintento ? (relojes.get(id)?.lecturaT0 ?? null) : (lecturaEnCurso?.t0 ?? null);
    // En un reintento los relojes siguen desde el primer pedido: es lo que esperó el público.
    if (!reintento || !relojes.has(id)) relojes.set(id, { lecturaT0: origen, pedidaT0: ahora });
    const slide: MetricaSlide = {
      id,
      titulo,
      intentos: (reintento ? (previa?.intentos ?? 1) : 0) + 1,
      directorMs: reintento ? (previa?.directorMs ?? null) : (lecturaEnCurso?.ms ?? null),
      primerTokenMs: reintento ? (previa?.primerTokenMs ?? null) : null,
      primerDibujoMs: reintento ? (previa?.primerDibujoMs ?? null) : null,
      codigoMs: null,
      listaMs: null,
      ideaADibujoMs: reintento ? (previa?.ideaADibujoMs ?? null) : null,
      ideaAListaMs: null,
      proveedor: null,
      modelo: null,
      rapido: null,
      cacheLeidos: null,
      tokensSalida: null,
      servidorPrimerEventoMs: null,
      servidorPrimerTextoMs: null,
    };
    publicar({ ...estado, slide, porSlide: { ...estado.porSlide, [id]: slide } });
  },

  primerToken(id: string) {
    const r = relojes.get(id);
    if (!r || estado.porSlide[id]?.primerTokenMs != null) return;
    cambiarSlide(id, { primerTokenMs: redondo(performance.now() - r.pedidaT0) });
  },

  /** La slide empezó a dibujarse en pantalla (primera vista previa visible). */
  dibujo(id: string) {
    const r = relojes.get(id);
    if (!r || estado.porSlide[id]?.primerDibujoMs != null) return;
    const ahora = performance.now();
    cambiarSlide(id, {
      primerDibujoMs: redondo(ahora - r.pedidaT0),
      ideaADibujoMs: r.lecturaT0 == null ? null : redondo(ahora - r.lecturaT0),
    });
  },

  codigo(id: string, servidor: Partial<MetricaSlide>) {
    const r = relojes.get(id);
    if (!r) return;
    cambiarSlide(id, { ...servidor, codigoMs: redondo(performance.now() - r.pedidaT0) });
  },

  /** La slide quedó lista (código completo, probado y visible). */
  lista(id: string) {
    const r = relojes.get(id);
    if (!r || estado.porSlide[id]?.listaMs != null) return;
    const ahora = performance.now();
    const listaMs = redondo(ahora - r.pedidaT0);
    const ideaAListaMs = r.lecturaT0 == null ? null : redondo(ahora - r.lecturaT0);
    const s = estado.porSlide[id];
    cambiarSlide(id, {
      listaMs,
      ideaAListaMs,
      // Sin vista previa (p. ej. no se pudo cortar el código), el primer dibujo es la slide lista.
      primerDibujoMs: s?.primerDibujoMs ?? listaMs,
      ideaADibujoMs: s?.ideaADibujoMs ?? ideaAListaMs,
    });
  },
};

export const leerMetricas = () => estado;
export function suscribirMetricas(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

export function useMetricas(): Metricas {
  return useSyncExternalStore(suscribirMetricas, leerMetricas, () => VACIO);
}
