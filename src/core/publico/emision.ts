import type { Paleta } from "../dominio/brief";
import { TRAMO_CODIGO, type CuerpoEstudio, type MensajePublico, type SlideLigera } from "../dominio/enlace";
import type { EstadoCharla, ReelPublico, Subtitulo } from "../dominio/protocolo";
import type { EstadoRica } from "../dominio/slide";
import type { FotoVisual } from "../dominio/visual";

/**
 * Lado del estudio del enlace en vivo, como lógica pura: guarda lo último que salió y, ante cada
 * cambio, devuelve SOLO lo que hay que mandar (mensajes sin sobre). El envoltorio con timers y
 * Supabase vive en `src/lib/publico.ts` (`Emisor`).
 */

/** Lo que el estudio sabe de una slide (alcanza con la forma: sirve el tipo de `src/lib` y el del core). */
export type SlideFuente = Omit<SlideLigera, "rica" | "sumas"> & {
  rica: {
    estado: EstadoRica;
    version: number;
    html: string | null;
    puntosAlPedir?: number;
    piezas?: { id: string; codigo: string; estado: string }[];
  };
};

/** Al público le llegan solo las piezas que ya anduvieron en la pantalla del speaker. */
function sumasDe({ puntos, rica }: SlideFuente): SlideLigera["sumas"] {
  if (rica.estado !== "lista" || rica.puntosAlPedir === undefined || puntos.length <= rica.puntosAlPedir) return undefined;
  const piezas = (rica.piezas ?? []).filter((p) => p.estado === "lista");
  return { desde: rica.puntosAlPedir, piezas: piezas.map(({ id, codigo }) => ({ id, codigo })) };
}
export type TableroFuente = { orden: string[]; actual: string | null; slides: Record<string, SlideFuente | undefined> };

export type EstadoEmision = {
  n: number;
  estado: EstadoCharla;
  orden: string[];
  actual: string | null;
  paleta: Paleta | null;
  slides: Record<string, SlideLigera>;
  /** Código ya emitido de cada interactiva (lo que deberían tener los celulares). */
  codigo: Record<string, { version: number; texto: string }>;
  reels: ReelPublico[];
  sub: Subtitulo;
  /** Mundo de la escena viva (null: la charla no usa escena). */
  visual: FotoVisual | null;
  /** Último reenvío de código por slide: para no contestarle lo mismo a cien celulares. */
  reenvios: Record<string, { desde: number; cuando: number }>;
  pongs: { desde: number; cuantos: number };
};

export const emisionInicial = (): EstadoEmision => ({
  n: 0,
  estado: { vivo: false, inicio: null },
  orden: [],
  actual: null,
  paleta: null,
  slides: {},
  codigo: {},
  reels: [],
  sub: { parcial: "", final: "" },
  visual: null,
  reenvios: {},
  pongs: { desde: 0, cuantos: 0 },
});

type Salida = [EstadoEmision, CuerpoEstudio[]];
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function prefijoComun(a: string, b: string): number {
  if (b.startsWith(a)) return a.length;
  const tope = Math.min(a.length, b.length);
  let i = 0;
  while (i < tope && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}

/** Parte un texto en tramos de código a partir de `desde`. */
function tramos(id: string, version: number, texto: string, desde: number): CuerpoEstudio[] {
  const salida: CuerpoEstudio[] = [];
  for (let i = desde; i < texto.length; i += TRAMO_CODIGO) {
    salida.push({ k: "codigo", id, version, desde: i, texto: texto.slice(i, i + TRAMO_CODIGO) });
  }
  return salida;
}

export function emitirEstado(s: EstadoEmision, estado: EstadoCharla): Salida {
  if (igual(s.estado, estado)) return [s, []];
  const n = s.n + 1;
  return [{ ...s, n, estado }, [{ k: "estado", n, estado }]];
}

export function emitirSub(s: EstadoEmision, sub: Subtitulo): Salida {
  if (igual(s.sub, sub)) return [s, []];
  return [{ ...s, sub }, [{ k: "sub", sub }]];
}

/** El mundo de la escena viva: numerado (un salto pide la foto, que lo trae entero). */
export function emitirVisual(s: EstadoEmision, visual: FotoVisual | null): Salida {
  if (igual(s.visual, visual)) return [s, []];
  const n = s.n + 1;
  return [{ ...s, n, visual }, [{ k: "visual", n, visual }]];
}

export function emitirReel(s: EstadoEmision, reel: ReelPublico): Salida {
  const n = s.n + 1;
  return [{ ...s, n, reels: [reel, ...s.reels.filter((r) => r.id !== reel.id)] }, [{ k: "reel", n, reel }]];
}

/**
 * El tablero cambió (o llegó más código del artista): devuelve las diferencias con lo ya emitido.
 * `parciales`: código a medio escribir de las interactivas que se están generando.
 * Orden de salida por slide: primero el código, después el estado; así «lista» llega con el código ya entregado.
 */
export function emitirTablero(s: EstadoEmision, fuente: TableroFuente, paleta: Paleta | null, parciales: Record<string, string> = {}): Salida {
  let n = s.n;
  const mensajes: CuerpoEstudio[] = [];
  const slides: Record<string, SlideLigera> = {};
  const codigo = { ...s.codigo };
  const orden = fuente.orden.filter((id) => fuente.slides[id]);
  let tableroDicho = false;

  for (const id of orden) {
    const f = fuente.slides[id]!;
    const r = f.rica;
    // Qué código hay para mostrar: lo que va escribiendo el artista, o el final.
    const texto = r.estado === "generando" ? parciales[id] : r.estado === "probando" || r.estado === "lista" ? (r.html ?? "") : "";
    let c = codigo[id];
    if (!c || c.version !== r.version) c = { version: r.version, texto: "" };
    if (texto !== undefined && texto !== c.texto) {
      const p = prefijoComun(c.texto, texto);
      mensajes.push(...tramos(id, r.version, texto, p));
      c = { version: r.version, texto };
    }
    if (c.texto || codigo[id]) codigo[id] = c;

    const antes = s.slides[id];
    const ligera: SlideLigera = {
      id: f.id,
      tema: f.tema,
      tipo: f.tipo,
      titulo: f.titulo,
      idea: f.idea,
      puntos: f.puntos,
      dato: f.dato,
      ...(f.dibujo ? { dibujo: f.dibujo } : {}),
      versionBase: f.versionBase,
      rica: { estado: r.estado, version: r.version, largo: c.texto.length },
      sumas: sumasDe(f),
    };
    slides[id] = ligera;
    const { rica: ra, ...baseAntes } = antes ?? { rica: null };
    const { rica: rd, ...baseAhora } = ligera;
    if (!antes || !igual(baseAntes, baseAhora)) {
      mensajes.push({ k: "slide", n: ++n, slide: ligera, orden, actual: fuente.actual });
      tableroDicho = true;
    } else if (!ra || ra.estado !== rd.estado || ra.version !== rd.version) {
      mensajes.push({ k: "rica", n: ++n, id, version: rd.version, estado: rd.estado, largo: rd.largo });
    }
  }
  for (const id of Object.keys(codigo)) if (!slides[id]) delete codigo[id];

  if (!tableroDicho && (!igual(s.orden, orden) || s.actual !== fuente.actual || !igual(s.paleta, paleta))) {
    mensajes.push({ k: "tablero", n: ++n, orden, actual: fuente.actual, paleta });
  }
  if (!mensajes.length && n === s.n) {
    // Solo pudo cambiar `largo` (nada que avisar): se guarda para la próxima foto.
    return [{ ...s, slides, codigo }, []];
  }
  return [{ ...s, n, orden, actual: fuente.actual, paleta, slides, codigo }, mensajes];
}

/** La foto para el que entra tarde o se perdió algo: todo menos el código. */
export function foto(s: EstadoEmision): CuerpoEstudio {
  return {
    k: "foto",
    n: s.n,
    estado: s.estado,
    orden: s.orden,
    actual: s.actual,
    paleta: s.paleta,
    slides: s.orden.map((id) => s.slides[id]).filter(Boolean),
    reels: s.reels,
    sub: s.sub,
    ...(s.visual ? { visual: s.visual } : {}),
  };
}

export const latido = (s: EstadoEmision): CuerpoEstudio => ({ k: "latido", n: s.n, vivo: s.estado.vivo });

/** Si otro celular pidió lo mismo hace menos de esto, no se reenvía: el broadcast ya le llegó a todos. */
export const VENTANA_REENVIO_MS = 1200;
const PONGS_POR_SEGUNDO = 20;

/**
 * Un celular pide algo. `foto: true` = hay que mandar la foto (el envoltorio junta varios «hola»
 * en una sola foto).
 */
export function atenderPedido(s: EstadoEmision, m: MensajePublico, ahora: number): { estado: EstadoEmision; mensajes: CuerpoEstudio[]; foto: boolean } {
  switch (m.k) {
    case "hola":
      return { estado: s, mensajes: [], foto: true };
    case "ping": {
      const ventana = ahora - s.pongs.desde >= 1000 ? { desde: ahora, cuantos: 0 } : s.pongs;
      if (ventana.cuantos >= PONGS_POR_SEGUNDO) return { estado: s, mensajes: [], foto: false };
      return { estado: { ...s, pongs: { ...ventana, cuantos: ventana.cuantos + 1 } }, mensajes: [{ k: "pong", id: m.id, t0: m.t0 }], foto: false };
    }
    case "pedir": {
      const c = s.codigo[m.rica];
      // Pide una versión que ya no existe: con la foto se entera de la nueva.
      if (!c || c.version !== m.version) return { estado: s, mensajes: [], foto: Boolean(s.slides[m.rica]) && c?.version !== m.version };
      if (m.desde >= c.texto.length) return { estado: s, mensajes: [], foto: false };
      const previo = s.reenvios[m.rica];
      if (previo && previo.desde <= m.desde && ahora - previo.cuando < VENTANA_REENVIO_MS) return { estado: s, mensajes: [], foto: false };
      return {
        estado: { ...s, reenvios: { ...s.reenvios, [m.rica]: { desde: m.desde, cuando: ahora } } },
        mensajes: tramos(m.rica, c.version, c.texto, m.desde),
        foto: false,
      };
    }
  }
}
