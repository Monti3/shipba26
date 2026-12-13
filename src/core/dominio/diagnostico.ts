/**
 * Diagnóstico del ensayo: latencias por lectura, sin transcripción ni claves.
 *
 * Todas las marcas están en la base de tiempo de performance.now() de la pestaña (la misma de
 * lg:lectura y lg:frame). El fin del audio solo se conoce en un replay (reloj del reproductor);
 * con audio de pestaña o micrófono el retraso del reconocedor (ASR) no se puede medir y queda null.
 * El primer cambio visible es una aproximación por requestAnimationFrame: no es el fotón en pantalla.
 */
export type DibujoEnsayo = "3D" | "2D" | "svg" | "slide" | "rica" | null;

export type MedicionLectura = {
  sesion: string;
  /** «A» y «B» en la comparación; «vivo» en un ensayo suelto. */
  corrida: string;
  epoch: number;
  seq: number;
  /** Revisión del mundo visual (V2) o versión de la slide (V1) que produjo esta lectura. */
  rev: number;
  finAudio: number | null;
  recibido: number;
  enviado: number;
  respondido: number;
  servidorMs: number | null;
  primerCambio: number | null;
  estable: number | null;
  dibujo: DibujoEnsayo;
  /** La lectura no cambió nada visible (seguir, ampliar sin novedad, orden sin evidencia). */
  sinCambio: boolean;
  /** Terminó en la slide clásica, sin mundo, mapa ni rica. */
  generica: boolean;
  cacheLeidos: number | null;
};

export type ContadoresEnsayo = {
  director: number;
  artista: number;
  errores: number;
  descartes: number;
  paginas: number;
  cierres: number;
  /** Cortes de reel que habría hecho el vivo: en el ensayo no se graba nada. */
  cortes: number;
  anuncios: number;
  subidas: number;
};

export const contadoresVacios = (): ContadoresEnsayo => ({
  director: 0,
  artista: 0,
  errores: 0,
  descartes: 0,
  paginas: 0,
  cierres: 0,
  cortes: 0,
  anuncios: 0,
  subidas: 0,
});

export type Estadistica = { n: number; p50: number | null; p95: number | null; max: number | null };

/** Percentil por rango más cercano (sin interpolar): con pocas muestras no inventa valores. */
export function percentil(valores: number[], p: number): number | null {
  if (!valores.length) return null;
  const orden = [...valores].sort((a, b) => a - b);
  const i = Math.min(orden.length - 1, Math.max(0, Math.ceil((p / 100) * orden.length) - 1));
  return orden[i];
}

export function estadistica(valores: (number | null | undefined)[]): Estadistica {
  const v = valores.filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0);
  return {
    n: v.length,
    p50: percentil(v, 50),
    p95: percentil(v, 95),
    max: v.length ? Math.max(...v) : null,
  };
}

const dif = (a: number | null | undefined, b: number | null | undefined) =>
  typeof a === "number" && typeof b === "number" && a > 0 && b > 0 ? Math.round(b - a) : null;

export type ResumenCorrida = {
  corrida: string;
  lecturas: number;
  /** Lecturas que produjeron un cambio visible / lecturas. */
  cobertura: number | null;
  genericas: number;
  dibujos: Record<string, number>;
  /** Final recibido → primer cambio útil: la meta (mediana ≤ 3 s, p95 ≤ 6 s). */
  total: Estadistica;
  asr: Estadistica;
  espera: Estadistica;
  modelo: Estadistica;
  servidor: Estadistica;
  render: Estadistica;
  estabilizacion: Estadistica;
  meta: { mediana: boolean | null; p95: boolean | null };
  contadores: ContadoresEnsayo;
  cacheLeidos: number;
};

export const META_MEDIANA_MS = 3000;
export const META_P95_MS = 6000;

export function resumirCorrida(corrida: string, mediciones: MedicionLectura[], contadores: ContadoresEnsayo): ResumenCorrida {
  const m = mediciones.filter((x) => x.corrida === corrida);
  const conCambio = m.filter((x) => !x.sinCambio && x.primerCambio !== null);
  const total = estadistica(conCambio.map((x) => dif(x.recibido, x.primerCambio)));
  const dibujos: Record<string, number> = {};
  for (const x of conCambio) dibujos[x.dibujo ?? "—"] = (dibujos[x.dibujo ?? "—"] ?? 0) + 1;
  return {
    corrida,
    lecturas: m.length,
    cobertura: m.length ? conCambio.length / m.length : null,
    genericas: conCambio.filter((x) => x.generica).length,
    dibujos,
    total,
    asr: estadistica(m.map((x) => dif(x.finAudio, x.recibido))),
    espera: estadistica(m.map((x) => dif(x.recibido, x.enviado))),
    modelo: estadistica(m.map((x) => dif(x.enviado, x.respondido))),
    servidor: estadistica(m.map((x) => x.servidorMs)),
    render: estadistica(conCambio.map((x) => dif(x.respondido, x.primerCambio))),
    estabilizacion: estadistica(conCambio.map((x) => dif(x.primerCambio, x.estable))),
    meta: {
      mediana: total.p50 === null ? null : total.p50 <= META_MEDIANA_MS,
      p95: total.p95 === null ? null : total.p95 <= META_P95_MS,
    },
    contadores,
    cacheLeidos: m.reduce((n, x) => n + (x.cacheLeidos ?? 0), 0),
  };
}

/**
 * Exportación local. Por defecto sin texto: solo tiempos, contadores y modos de dibujo.
 * Nunca lleva claves (no las conoce) ni el brief.
 */
export function exportarDiagnostico(entrada: {
  version: string;
  proveedor: string;
  velocidad: number;
  mediciones: MedicionLectura[];
  resumenes: ResumenCorrida[];
  simulado: boolean;
  transcripcion?: { corrida: string; seq: number; texto: string }[];
}) {
  return {
    formato: "lg-diagnostico-ensayo",
    version: entrada.version,
    generado: new Date().toISOString(),
    proveedor: entrada.proveedor,
    simulado: entrada.simulado,
    velocidad: entrada.velocidad,
    baseDeTiempo: "performance.now() de la pestaña del ensayo (ms); RAF aproxima la presentación",
    resumenes: entrada.resumenes,
    mediciones: entrada.mediciones,
    ...(entrada.transcripcion ? { transcripcion: entrada.transcripcion } : {}),
  };
}
