/**
 * Registro mínimo del lado del navegador: errores y latencias, sin servicios de terceros.
 *
 * - Guarda los últimos eventos en memoria y en localStorage («lg-registro»): se leen en
 *   /diagnostico (sirve en el celular, donde no hay consola) o con `window.__lg.registro()`.
 * - Manda los errores y las latencias de /api/* a /api/registro, que los escribe como una
 *   línea JSON en los logs del servidor (en Vercel: Logs del proyecto, buscar «"lg":"cliente"»).
 * - Se enciende solo desde src/instrumentation-client.ts; no hay que tocar componentes.
 *
 * Para medir algo propio: `registrar({ tipo: "latencia", nombre: "mi-paso", ms })` o `medir()`.
 */

export type TipoEvento = "error" | "latencia" | "slide" | "nav" | "vital";

export type Evento = {
  /** Epoch en ms. */
  t: number;
  tipo: TipoEvento;
  nombre: string;
  ms?: number;
  /** Código HTTP, cuando aplica. */
  estado?: number;
  detalle?: string;
  ruta?: string;
};

const CLAVE = "lg-registro";
const MAX_GUARDADOS = 300;
const MAX_POR_ENVIO = 40;
const ENVIAR_CADA_MS = 15_000;

let eventos: Evento[] = [];
let pendientes: Evento[] = [];
let guardado: ReturnType<typeof setTimeout> | null = null;
let iniciado = false;

const recortar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function registrar(e: Omit<Evento, "t" | "ruta"> & { t?: number }) {
  const evento: Evento = {
    t: e.t ?? Date.now(),
    tipo: e.tipo,
    nombre: recortar(e.nombre, 120),
    ...(e.ms !== undefined ? { ms: Math.round(e.ms) } : {}),
    ...(e.estado !== undefined ? { estado: e.estado } : {}),
    ...(e.detalle ? { detalle: recortar(e.detalle, 600) } : {}),
    ...(typeof location !== "undefined" ? { ruta: location.pathname } : {}),
  };
  // Arreglo nuevo en cada evento: así `useSyncExternalStore` nota el cambio.
  eventos = [...eventos, evento].slice(-MAX_GUARDADOS);
  // Al servidor solo va lo que sirve para diagnosticar: errores y latencias de la API.
  if (evento.tipo !== "nav" && evento.tipo !== "vital") {
    pendientes.push(evento);
    if (pendientes.length > MAX_POR_ENVIO * 3) pendientes = pendientes.slice(-MAX_POR_ENVIO);
    if (evento.tipo === "error") setTimeout(enviar, 1500);
  }
  guardarLuego();
  avisar();
}

const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

/** Para `useSyncExternalStore`: avisa cada vez que entra o se borra un evento. */
export function suscribirRegistro(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  return () => void oyentes.delete(alCambiar);
}

/** Mide una promesa y la registra como latencia (o como error si falla). */
export async function medir<T>(nombre: string, tarea: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    const r = await tarea();
    registrar({ tipo: "latencia", nombre, ms: performance.now() - t0 });
    return r;
  } catch (e) {
    registrar({ tipo: "error", nombre, ms: performance.now() - t0, detalle: mensajeDe(e) });
    throw e;
  }
}

/** Los eventos guardados, del más viejo al más nuevo. No modificar el arreglo. */
export function leerRegistro(): readonly Evento[] {
  return eventos;
}

export function limpiarRegistro() {
  eventos = [];
  pendientes = [];
  try {
    localStorage.removeItem(CLAVE);
  } catch {}
  avisar();
}

export function mensajeDe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  if (typeof e === "string") return e;
  try {
    return JSON.stringify(e) ?? String(e);
  } catch {
    return String(e);
  }
}

function guardarLuego() {
  if (guardado || typeof window === "undefined") return;
  guardado = setTimeout(() => {
    guardado = null;
    try {
      localStorage.setItem(CLAVE, JSON.stringify(eventos));
    } catch {}
  }, 800);
}

function enviar() {
  if (pendientes.length === 0 || typeof navigator === "undefined" || !navigator.sendBeacon) return;
  const lote = pendientes.splice(0, MAX_POR_ENVIO);
  try {
    const cuerpo = new Blob([JSON.stringify({ eventos: lote })], { type: "application/json" });
    navigator.sendBeacon("/api/registro", cuerpo);
  } catch {}
}

/** Engancha los escuchas globales. Idempotente. */
export function iniciarRegistro() {
  if (iniciado || typeof window === "undefined") return;
  iniciado = true;

  try {
    const previo = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    if (Array.isArray(previo)) eventos = [...previo, ...eventos].slice(-MAX_GUARDADOS);
  } catch {}

  window.addEventListener("error", (e) => {
    // Recursos que no cargaron (script, imagen) llegan sin `message`.
    const destino = e.target as (HTMLElement & { src?: string; href?: string }) | null;
    if (destino && destino !== (window as unknown) && !e.message) {
      registrar({ tipo: "error", nombre: "recurso", detalle: destino.src || destino.href || destino.tagName });
      return;
    }
    registrar({
      tipo: "error",
      nombre: "js",
      detalle: `${e.message} (${(e.filename ?? "").split("/").pop()}:${e.lineno}:${e.colno})`,
    });
  }, true);

  window.addEventListener("unhandledrejection", (e) => {
    registrar({ tipo: "error", nombre: "promesa", detalle: mensajeDe(e.reason) });
  });

  // Las slides generadas avisan por postMessage cuando rompen (src/lib/documento.ts).
  window.addEventListener("message", (e) => {
    const d = e.data as { lg?: boolean; token?: string; tipo?: string; detalle?: string } | null;
    if (d?.lg && d.tipo === "error") {
      registrar({ tipo: "slide", nombre: String(d.token ?? "slide"), detalle: String(d.detalle ?? "error") });
    }
  });

  if (typeof PerformanceObserver !== "undefined") {
    observar("resource", (entrada) => {
      const r = entrada as PerformanceResourceTiming & { responseStatus?: number };
      const url = new URL(r.name, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith("/api/") || url.pathname === "/api/registro") return;
      const estado = r.responseStatus || undefined;
      registrar({
        tipo: estado && estado >= 400 ? "error" : "latencia",
        nombre: url.pathname,
        ms: r.duration,
        estado,
        // En streaming, `ms` es hasta el último byte; esto es hasta el primero.
        detalle: r.responseStart > 0 ? `primer byte ${Math.round(r.responseStart - r.startTime)} ms` : undefined,
      });
    });
    let cargaAnotada = false;
    observar("navigation", (entrada) => {
      if (cargaAnotada) return;
      cargaAnotada = true;
      const n = entrada as PerformanceNavigationTiming;
      registrar({ tipo: "nav", nombre: "carga", ms: n.loadEventEnd || n.domContentLoadedEventEnd || n.duration });
    });
    observar("largest-contentful-paint", (entrada) => {
      registrar({ tipo: "vital", nombre: "LCP", ms: entrada.startTime });
    });
  }

  setInterval(enviar, ENVIAR_CADA_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      try {
        localStorage.setItem(CLAVE, JSON.stringify(eventos));
      } catch {}
      enviar();
    }
  });

  (window as unknown as { __lg?: unknown }).__lg = {
    registro: leerRegistro,
    limpiar: limpiarRegistro,
    tabla: () => console.table(leerRegistro()),
  };
}

function observar(tipo: string, alEntrar: (e: PerformanceEntry) => void) {
  try {
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) {
        try {
          alEntrar(e);
        } catch {}
      }
    }).observe({ type: tipo, buffered: true });
  } catch {
    // tipo no soportado en este navegador
  }
}

/** Resumen por nombre: cantidad, mediana y p95 de las latencias. Función pura (testeada). */
export function resumirLatencias(lista: readonly Evento[]): { nombre: string; n: number; p50: number; p95: number; errores: number }[] {
  const grupos = new Map<string, { ms: number[]; errores: number }>();
  for (const e of lista) {
    if (e.tipo !== "latencia" && !(e.tipo === "error" && e.nombre.startsWith("/api/"))) continue;
    const g = grupos.get(e.nombre) ?? { ms: [], errores: 0 };
    if (e.tipo === "error") g.errores++;
    else if (e.ms !== undefined) g.ms.push(e.ms);
    grupos.set(e.nombre, g);
  }
  const percentil = (orden: number[], p: number) =>
    orden.length ? orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)] : 0;
  return [...grupos.entries()]
    .map(([nombre, g]) => {
      const orden = [...g.ms].sort((a, b) => a - b);
      return { nombre, n: orden.length, p50: percentil(orden, 50), p95: percentil(orden, 95), errores: g.errores };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}
