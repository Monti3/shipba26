import type { Paleta } from "../dominio/brief";
import type { CuerpoPublico, MensajeEstudio, SlideLigera } from "../dominio/enlace";
import type { EstadoCharla, ReelPublico, Subtitulo } from "../dominio/protocolo";
import type { FotoVisual } from "../dominio/visual";

/**
 * Lado del celular del enlace en vivo, como reductor puro (ver `dominio/enlace.ts`).
 * Le pasan cosas (se abrió o cayó el canal, llegó un mensaje, pasó un segundo, volvió la red,
 * la pestaña volvió a verse) y devuelve el estado nuevo más EFECTOS: abrir o cerrar el canal,
 * mandarle algo al estudio, avisar que salió un reel. No toca red, timers ni `Date.now()`.
 */

/** Cómo está MI conexión (no la del speaker). */
export type Enlace = "conectando" | "conectado" | "reconectando" | "sin-conexion";
/** ¿El estudio contesta? `ausente`: el canal anda pero nadie emite. */
export type Estudio = "desconocido" | "presente" | "ausente";

export type Diagnostico = {
  recibidos: number;
  duplicados: number;
  /** Saltos de numeración detectados (mensajes perdidos). */
  huecos: number;
  fotos: number;
  /** Pedidos de código faltante. */
  pedidos: number;
  reconexiones: number;
  /** Últimas latencias medidas (ms), la más nueva al final. */
  latencias: number[];
};

export type EstadoRecepcion = {
  /** Quién soy en el canal (para reconocer mis pongs). */
  id: string;
  enlace: Enlace;
  estudio: Estudio;
  /** El estudio habla un protocolo más nuevo: hay que recargar. */
  desactualizado: boolean;
  enLinea: boolean;
  intento: number;
  /** Cuándo toca el próximo intento de conexión. */
  reintentoEn: number | null;
  /** Hay un intento de abrir el canal en curso desde este momento. */
  abriendoDesde: number | null;
  abiertoDesde: number | null;
  conectoAlgunaVez: boolean;
  ocultoDesde: number | null;
  ultimoMensaje: number | null;
  ultimoHola: number | null;
  /** Ya se reabrió el canal por silencio y sigue sin haber señal: no insistir reabriendo. */
  reabiertoPorSilencio: boolean;

  epoca: string | null;
  /** Último número de secuencia aplicado. */
  n: number;
  tieneFoto: boolean;
  estado: EstadoCharla;
  orden: string[];
  actual: string | null;
  paleta: Paleta | null;
  slides: Record<string, SlideLigera>;
  reels: ReelPublico[];
  sub: Subtitulo;
  /** Mundo de la escena viva (null: la charla no usa escena o todavía no dibujó). */
  visual: FotoVisual | null;
  /** Código recibido de cada interactiva (puede estar incompleto). */
  codigo: Record<string, { version: number; texto: string }>;
  /** Slide que está en pantalla: su código se pide primero. */
  mirando: string | null;
  pedidos: Record<string, number>;

  reloj: {
    /** Reloj del estudio menos el mío (ms). Null hasta el primer pong. */
    desfase: number | null;
    rtt: number | null;
    pingEn: number | null;
    pings: number;
  };
  diag: Diagnostico;
};

export type EventoRecepcion =
  | { tipo: "transporte"; estado: "abierto" | "caido" }
  | { tipo: "mensaje"; mensaje: MensajeEstudio }
  | { tipo: "incompatible" }
  /** Pasó un rato (≈1 s): vencimientos, reintentos, pedidos pendientes. */
  | { tipo: "tic" }
  | { tipo: "red"; enLinea: boolean }
  | { tipo: "visibilidad"; visible: boolean }
  | { tipo: "mirar"; id: string | null }
  /** El público pide reconectar. `forzar`: canal nuevo aunque el actual parezca andar. */
  | { tipo: "reintentar"; forzar?: boolean };

export type EfectoRecepcion =
  /** Cerrar el canal que haya y abrir uno nuevo. */
  | { tipo: "abrir" }
  | { tipo: "cerrar" }
  | { tipo: "enviar"; mensaje: CuerpoPublico }
  | { tipo: "reel-nuevo"; reel: ReelPublico };

export const recepcionInicial = (id: string, enLinea = true): EstadoRecepcion => ({
  id,
  enlace: enLinea ? "conectando" : "sin-conexion",
  estudio: "desconocido",
  desactualizado: false,
  enLinea,
  intento: 0,
  reintentoEn: null,
  abriendoDesde: null,
  abiertoDesde: null,
  conectoAlgunaVez: false,
  ocultoDesde: null,
  ultimoMensaje: null,
  ultimoHola: null,
  reabiertoPorSilencio: false,
  epoca: null,
  n: 0,
  tieneFoto: false,
  estado: { vivo: false, inicio: null },
  orden: [],
  actual: null,
  paleta: null,
  slides: {},
  reels: [],
  sub: { parcial: "", final: "" },
  visual: null,
  codigo: {},
  mirando: null,
  pedidos: {},
  reloj: { desfase: null, rtt: null, pingEn: null, pings: 0 },
  diag: { recibidos: 0, duplicados: 0, huecos: 0, fotos: 0, pedidos: 0, reconexiones: 0, latencias: [] },
});

/* ------------------------- tiempos ------------------------- */

/** Espera antes del intento número `intento` (0 = el primero): 0,5 s, 1 s, 2 s… hasta 8 s, ±25 % al azar. */
export function demoraReintento(intento: number, azar = 0.5): number {
  const base = Math.min(8000, 500 * 2 ** Math.max(0, intento));
  return Math.round(base * (0.75 + 0.5 * Math.min(1, Math.max(0, azar))));
}
/** Un intento de abrir que no contesta en este tiempo se da por caído. */
export const ESPERA_APERTURA_MS = 8000;
/** Sin respuesta al «hola» en este tiempo: el estudio no está (la charla no empezó o se fue). */
export const ESPERA_ESTUDIO_MS = 2500;
/** El estudio late cada 4 s: con este silencio se lo da por ausente y se reabre el canal una vez. */
export const SILENCIO_MS = 9500;
/** Volver de segundo plano después de este tiempo: el socket puede estar muerto, se reabre. */
export const OCULTO_MS = 4000;
const CADA_HOLA_MS = 5000;
const CADA_PEDIDO_MS = 2500;
const MUESTRAS_LATENCIA = 40;

/* ------------------------- reductor ------------------------- */

type Salida = readonly [EstadoRecepcion, readonly EfectoRecepcion[]];
const hola = (s: EstadoRecepcion): EfectoRecepcion => ({ tipo: "enviar", mensaje: { k: "hola", id: s.id, desde: s.n } });

function abrir(s: EstadoRecepcion, ahora: number): Salida {
  // «Conectando» solo la primera vez; después de varios fallos se sigue diciendo «sin conexión» aunque se reintente.
  const enlace: Enlace = !s.conectoAlgunaVez && s.intento === 0 ? "conectando" : s.intento >= 4 ? "sin-conexion" : "reconectando";
  return [{ ...s, enlace, reintentoEn: null, abriendoDesde: ahora, abiertoDesde: null }, [{ tipo: "abrir" }]];
}

function caer(s: EstadoRecepcion, ahora: number): Salida {
  if (!s.enLinea) return [{ ...s, enlace: "sin-conexion", reintentoEn: null, abriendoDesde: null, abiertoDesde: null }, [{ tipo: "cerrar" }]];
  return [
    {
      ...s,
      // Después de varios intentos fallidos ya no es «un momento»: se dice sin vueltas.
      enlace: s.intento >= 4 ? "sin-conexion" : "reconectando",
      reintentoEn: ahora + demoraReintento(s.intento, (ahora % 997) / 997),
      intento: s.intento + 1,
      abriendoDesde: null,
      abiertoDesde: null,
    },
    [{ tipo: "cerrar" }],
  ];
}

/** Lo que le falta de código a una slide, si hace falta pedirlo. */
function falta(s: EstadoRecepcion, id: string): { version: number; desde: number } | null {
  const slide = s.slides[id];
  if (!slide) return null;
  const { estado, version, largo } = slide.rica;
  if (estado !== "generando" && estado !== "probando" && estado !== "lista") return null;
  const c = s.codigo[id];
  const tengo = c && c.version === version ? c.texto.length : 0;
  return tengo < largo ? { version, desde: tengo } : null;
}

/** Pide el código que falta: primero la slide en pantalla y la actual; después, de a una, el resto. */
function pedirFaltantes(s: EstadoRecepcion, ahora: number, conRelleno = false): Salida {
  if (s.enlace !== "conectado") return [s, []];
  const efectos: EfectoRecepcion[] = [];
  const pedidos = { ...s.pedidos };
  const pedir = (id: string) => {
    const f = falta(s, id);
    if (!f || (pedidos[id] !== undefined && ahora - pedidos[id] < CADA_PEDIDO_MS)) return false;
    pedidos[id] = ahora;
    efectos.push({ tipo: "enviar", mensaje: { k: "pedir", id: s.id, rica: id, version: f.version, desde: f.desde } });
    return true;
  };
  const urgentes = [...new Set([s.mirando, s.actual].filter((x): x is string => Boolean(x)))];
  urgentes.forEach(pedir);
  if (conRelleno && !efectos.length && !urgentes.some((id) => falta(s, id))) {
    // De atrás para adelante: lo más reciente es lo más probable de mirar.
    for (let i = s.orden.length - 1; i >= 0; i--) if (pedir(s.orden[i])) break;
  }
  if (!efectos.length) return [s, []];
  return [{ ...s, pedidos, diag: { ...s.diag, pedidos: s.diag.pedidos + efectos.length } }, efectos];
}

const encadenar = (a: Salida, f: (s: EstadoRecepcion) => Salida): Salida => {
  const b = f(a[0]);
  return [b[0], [...a[1], ...b[1]]];
};

function alMensaje(s0: EstadoRecepcion, m: MensajeEstudio, ahora: number): Salida {
  const efectos: EfectoRecepcion[] = [];
  let s: EstadoRecepcion = {
    ...s0,
    estudio: "presente",
    ultimoMensaje: ahora,
    reabiertoPorSilencio: false,
    diag: { ...s0.diag, recibidos: s0.diag.recibidos + 1 },
  };

  // El estudio se recargó: es otra emisión, lo anterior no vale.
  if (s.epoca !== m.e) {
    const habia = s.epoca !== null;
    s = { ...s, epoca: m.e, n: 0, tieneFoto: false, ...(habia ? { orden: [], actual: null, slides: {}, codigo: {}, pedidos: {}, sub: { parcial: "", final: "" }, visual: null } : {}) };
    if (habia && m.k !== "foto") {
      efectos.push(hola(s));
      s = { ...s, ultimoHola: ahora };
    }
  }

  // Latencia: reloj del estudio cuando pasó vs. cuando me llegó, corregido por el desfase.
  if (m.k !== "pong" && s.reloj.desfase !== null) {
    const ms = Math.max(0, Math.round(ahora + s.reloj.desfase - m.t));
    s = { ...s, diag: { ...s.diag, latencias: [...s.diag.latencias, ms].slice(-MUESTRAS_LATENCIA) } };
  }

  const pedirFoto = () => {
    if (s.ultimoHola !== null && ahora - s.ultimoHola < 1000) return;
    efectos.push(hola(s));
    s = { ...s, ultimoHola: ahora };
  };

  switch (m.k) {
    case "pong": {
      if (m.id !== s.id) return [s, efectos];
      const rtt = Math.max(0, ahora - m.t0);
      // Se queda con la muestra de ida y vuelta más corta: es la que menos error tiene.
      if (s.reloj.rtt === null || rtt <= s.reloj.rtt + 20) {
        s = { ...s, reloj: { ...s.reloj, rtt, desfase: Math.round(m.t - (m.t0 + rtt / 2)) } };
      }
      return [s, efectos];
    }
    case "sub":
      return [{ ...s, sub: m.sub }, efectos];
    case "latido":
      if (m.n > s.n) {
        s = { ...s, diag: { ...s.diag, huecos: s.diag.huecos + 1 } };
        pedirFoto();
      } else if (!s.tieneFoto) pedirFoto();
      return [s, efectos];
    case "codigo": {
      const slide = s.slides[m.id];
      let c = s.codigo[m.id];
      if (c && c.version > m.version) return [s, efectos];
      if (slide && slide.rica.version > m.version) return [s, efectos];
      if (!c || c.version < m.version) c = { version: m.version, texto: "" };
      if (m.desde > c.texto.length) {
        // Falta un tramo en el medio: se guarda lo que hay y se pide desde ahí.
        s = { ...s, codigo: { ...s.codigo, [m.id]: c }, diag: { ...s.diag, huecos: s.diag.huecos + 1 } };
        const ultimo = s.pedidos[m.id];
        if (ultimo === undefined || ahora - ultimo >= 800) {
          efectos.push({ tipo: "enviar", mensaje: { k: "pedir", id: s.id, rica: m.id, version: m.version, desde: c.texto.length } });
          s = { ...s, pedidos: { ...s.pedidos, [m.id]: ahora }, diag: { ...s.diag, pedidos: s.diag.pedidos + 1 } };
        }
        return [s, efectos];
      }
      const fin = m.desde + m.texto.length;
      if (fin <= c.texto.length && c.texto.startsWith(m.texto, m.desde)) {
        return [{ ...s, diag: { ...s.diag, duplicados: s.diag.duplicados + 1 } }, efectos];
      }
      return [{ ...s, codigo: { ...s.codigo, [m.id]: { version: m.version, texto: c.texto.slice(0, m.desde) + m.texto } } }, efectos];
    }
    case "foto": {
      if (m.n < s.n) {
        // Foto vieja (se cruzó con mensajes más nuevos): se pide otra.
        pedirFoto();
        return [{ ...s, diag: { ...s.diag, duplicados: s.diag.duplicados + 1 } }, efectos];
      }
      const slides: Record<string, SlideLigera> = {};
      for (const sl of m.slides) slides[sl.id] = sl;
      const codigo: EstadoRecepcion["codigo"] = {};
      for (const [id, c] of Object.entries(s.codigo)) if (slides[id] && slides[id].rica.version === c.version) codigo[id] = c;
      s = {
        ...s,
        n: m.n,
        tieneFoto: true,
        estado: m.estado,
        orden: m.orden,
        actual: m.actual,
        paleta: m.paleta,
        slides,
        reels: m.reels,
        sub: m.sub,
        visual: m.visual ?? null,
        codigo,
        diag: { ...s.diag, fotos: s.diag.fotos + 1 },
      };
      return encadenar([s, efectos], (x) => pedirFaltantes(x, ahora));
    }
    default: {
      // Mensajes numerados.
      if (m.n <= s.n) return [{ ...s, diag: { ...s.diag, duplicados: s.diag.duplicados + 1 } }, efectos];
      if (m.n > s.n + 1 && s.tieneFoto) {
        s = { ...s, diag: { ...s.diag, huecos: s.diag.huecos + 1 } };
        pedirFoto();
      }
      s = { ...s, n: m.n };
      switch (m.k) {
        case "estado":
          return [{ ...s, estado: m.estado }, efectos];
        case "tablero":
          return encadenar([{ ...s, orden: m.orden, actual: m.actual, paleta: m.paleta ?? s.paleta }, efectos], (x) => pedirFaltantes(x, ahora));
        case "slide": {
          const c = s.codigo[m.slide.id];
          const codigo = c && c.version < m.slide.rica.version ? { ...s.codigo, [m.slide.id]: { version: m.slide.rica.version, texto: "" } } : s.codigo;
          s = { ...s, codigo, orden: m.orden, actual: m.actual, slides: { ...s.slides, [m.slide.id]: m.slide } };
          return encadenar([s, efectos], (x) => pedirFaltantes(x, ahora));
        }
        case "rica": {
          const slide = s.slides[m.id];
          if (!slide) {
            pedirFoto();
            return [s, efectos];
          }
          const c = s.codigo[m.id];
          const codigo = c && c.version < m.version ? { ...s.codigo, [m.id]: { version: m.version, texto: "" } } : s.codigo;
          s = { ...s, codigo, slides: { ...s.slides, [m.id]: { ...slide, rica: { estado: m.estado, version: m.version, largo: m.largo } } } };
          return encadenar([s, efectos], (x) => pedirFaltantes(x, ahora));
        }
        case "visual":
          return [{ ...s, visual: m.visual }, efectos];
        case "reel":
          efectos.push({ tipo: "reel-nuevo", reel: m.reel });
          return [{ ...s, reels: [m.reel, ...s.reels.filter((r) => r.id !== m.reel.id)] }, efectos];
      }
    }
  }
}

function alTic(s: EstadoRecepcion, ahora: number): Salida {
  if (!s.enLinea || s.desactualizado) return [s, []];
  // Toca reintentar.
  if (s.reintentoEn !== null && ahora >= s.reintentoEn) return abrir(s, ahora);
  // El intento de abrir no contestó.
  if (s.abriendoDesde !== null && ahora - s.abriendoDesde >= ESPERA_APERTURA_MS) return caer(s, ahora);
  if (s.enlace !== "conectado" || s.abiertoDesde === null) return [s, []];

  const efectos: EfectoRecepcion[] = [];
  let x = s;
  const silencio = ahora - Math.max(x.ultimoMensaje ?? 0, x.abiertoDesde ?? 0);
  if (x.estudio === "presente" && silencio >= SILENCIO_MS) {
    // Ni un latido: o se fue el estudio, o mi socket está muerto. Se reabre una vez para descartar lo segundo.
    if (!x.reabiertoPorSilencio) return abrir({ ...x, estudio: "ausente", reabiertoPorSilencio: true }, ahora);
    x = { ...x, estudio: "ausente" };
  } else if (x.estudio === "desconocido" && silencio >= ESPERA_ESTUDIO_MS) {
    x = { ...x, estudio: "ausente" };
  }
  // Mientras el estudio no contesta se vuelve a saludar: contesta apenas abre el canal.
  if (x.estudio !== "presente" && (x.ultimoHola === null || ahora - x.ultimoHola >= CADA_HOLA_MS)) {
    efectos.push(hola(x));
    x = { ...x, ultimoHola: ahora };
  }
  // Reloj: tres muestras seguidas al entrar y después una cada tanto.
  if (x.estudio === "presente" && (x.reloj.pingEn === null || ahora - x.reloj.pingEn >= (x.reloj.pings < 3 ? 1500 : 45_000))) {
    efectos.push({ tipo: "enviar", mensaje: { k: "ping", id: x.id, t0: ahora } });
    x = { ...x, reloj: { ...x.reloj, pingEn: ahora, pings: x.reloj.pings + 1 } };
  }
  return encadenar([x, efectos], (y) => (y.estudio === "presente" ? pedirFaltantes(y, ahora, true) : [y, []]));
}

export function reducirRecepcion(s: EstadoRecepcion, ev: EventoRecepcion, ahora: number): Salida {
  switch (ev.tipo) {
    case "transporte": {
      if (ev.estado === "caido") return s.enlace === "sin-conexion" && !s.enLinea ? [s, []] : caer(s, ahora);
      const volvio = s.enlace === "reconectando" || s.enlace === "sin-conexion";
      const x: EstadoRecepcion = {
        ...s,
        enlace: "conectado",
        intento: 0,
        reintentoEn: null,
        abriendoDesde: null,
        abiertoDesde: ahora,
        ultimoHola: ahora,
        conectoAlgunaVez: true,
        // Hasta que conteste no se sabe si el estudio está; si ya se lo daba por ausente, sigue así.
        estudio: s.estudio === "ausente" ? "ausente" : "desconocido",
        reloj: { ...s.reloj, pingEn: ahora, pings: s.reloj.pings + 1 },
        diag: { ...s.diag, reconexiones: s.diag.reconexiones + (volvio ? 1 : 0) },
      };
      return [x, [hola(x), { tipo: "enviar", mensaje: { k: "ping", id: x.id, t0: ahora } }]];
    }
    case "mensaje":
      return alMensaje(s, ev.mensaje, ahora);
    case "incompatible":
      return s.desactualizado ? [s, []] : [{ ...s, desactualizado: true }, []];
    case "tic":
      return alTic(s, ahora);
    case "red":
      if (ev.enLinea === s.enLinea) return [s, []];
      if (!ev.enLinea) return [{ ...s, enLinea: false, enlace: "sin-conexion", reintentoEn: null, abriendoDesde: null, abiertoDesde: null }, [{ tipo: "cerrar" }]];
      return abrir({ ...s, enLinea: true, intento: 0, enlace: "reconectando" }, ahora);
    case "visibilidad": {
      if (!ev.visible) return [{ ...s, ocultoDesde: s.ocultoDesde ?? ahora }, []];
      const oculto = s.ocultoDesde === null ? 0 : ahora - s.ocultoDesde;
      const x = { ...s, ocultoDesde: null };
      if (!x.enLinea) return [x, []];
      // Mucho tiempo en segundo plano: el sistema pudo matar el socket sin avisar. Canal nuevo.
      if (oculto >= OCULTO_MS || x.enlace !== "conectado") return abrir({ ...x, intento: 0, enlace: "reconectando" }, ahora);
      // Poco tiempo: alcanza con ponerse al día.
      return [{ ...x, ultimoHola: ahora }, [hola(x)]];
    }
    case "mirar":
      if (ev.id === s.mirando) return [s, []];
      return pedirFaltantes({ ...s, mirando: ev.id }, ahora);
    case "reintentar":
      return s.enlace === "conectado" && !ev.forzar ? [{ ...s, ultimoHola: ahora }, [hola(s)]] : abrir({ ...s, enLinea: true, intento: 0 }, ahora);
  }
}

/* ------------------------- lo que mira la interfaz ------------------------- */

export type Senal =
  | "conectando"
  | "conectado"
  | "reconectando"
  | "sin-conexion"
  /** Mi conexión anda, pero el estudio no emite. */
  | "sin-estudio"
  | "desactualizado";

/** Un solo estado honesto para mostrar. */
export function senal(s: Pick<EstadoRecepcion, "enlace" | "estudio" | "desactualizado">): Senal {
  if (s.desactualizado) return "desactualizado";
  if (s.enlace !== "conectado") return s.enlace;
  return s.estudio === "ausente" ? "sin-estudio" : s.estudio === "presente" ? "conectado" : "conectando";
}

export const ETIQUETA_SENAL: Record<Senal, string> = {
  conectando: "Conectando…",
  conectado: "Conectado",
  reconectando: "Reconectando…",
  "sin-conexion": "Sin conexión",
  "sin-estudio": "Sin señal del speaker",
  desactualizado: "Recargá la página",
};

/**
 * Código completo de la interactiva (ya terminó de escribirse), aunque el estudio todavía la esté
 * probando: sirve para ir cargándola oculta. Mostrarla, recién con `codigoListo`.
 */
export function codigoCompleto(s: Pick<EstadoRecepcion, "slides" | "codigo">, id: string): string | null {
  const slide = s.slides[id];
  const c = s.codigo[id];
  if (!slide || (slide.rica.estado !== "lista" && slide.rica.estado !== "probando") || !c || c.version !== slide.rica.version) return null;
  if (!slide.rica.largo || c.texto.length < slide.rica.largo) return null;
  return c.texto.slice(0, slide.rica.largo);
}

/** Código completo y verificado por el estudio, o null si todavía no se puede mostrar. */
export function codigoListo(s: Pick<EstadoRecepcion, "slides" | "codigo">, id: string): string | null {
  return s.slides[id]?.rica.estado === "lista" ? codigoCompleto(s, id) : null;
}

/** Código a medio llegar de una interactiva que se está escribiendo (para el dibujo progresivo). */
export function codigoParcial(s: Pick<EstadoRecepcion, "slides" | "codigo">, id: string): string | null {
  const slide = s.slides[id];
  const c = s.codigo[id];
  if (!slide || !c || c.version !== slide.rica.version) return null;
  if (slide.rica.estado !== "generando" && slide.rica.estado !== "probando") return null;
  return c.texto || null;
}

export type ResumenLatencia = { ultima: number | null; mediana: number | null; p95: number | null; muestras: number };
export function resumirLatencia(latencias: readonly number[]): ResumenLatencia {
  if (!latencias.length) return { ultima: null, mediana: null, p95: null, muestras: 0 };
  const o = [...latencias].sort((a, b) => a - b);
  return {
    ultima: latencias[latencias.length - 1],
    mediana: o[Math.floor((o.length - 1) / 2)],
    p95: o[Math.min(o.length - 1, Math.ceil(o.length * 0.95) - 1)],
    muestras: o.length,
  };
}

/** Inicio de la charla en MI reloj (el del estudio puede estar corrido). */
export const inicioLocal = (s: Pick<EstadoRecepcion, "estado" | "reloj">): number | null =>
  s.estado.inicio === null ? null : s.estado.inicio - (s.reloj.desfase ?? 0);

/**
 * Navegación: qué slide se ve. `elegida` null = siguiendo el vivo.
 * Si llega una slide nueva y el público está atrás, NO se lo arrastra: `nuevas` cuenta cuántas tiene por delante.
 */
export function navegacion(s: Pick<EstadoRecepcion, "orden" | "actual" | "slides">, elegida: string | null) {
  const orden = s.orden.filter((id) => s.slides[id]);
  const vivo = s.actual && s.slides[s.actual] ? s.actual : (orden[orden.length - 1] ?? null);
  const id = elegida && s.slides[elegida] ? elegida : vivo;
  const indice = id ? orden.indexOf(id) : -1;
  const iVivo = vivo ? orden.indexOf(vivo) : -1;
  return {
    id,
    indice,
    total: orden.length,
    siguiendo: id === vivo,
    anterior: indice > 0 ? orden[indice - 1] : null,
    siguiente: indice >= 0 && indice < orden.length - 1 ? orden[indice + 1] : null,
    vivo,
    /** Slides que quedaron por delante de la que estoy mirando (hasta la actual). */
    nuevas: id !== vivo && iVivo > indice ? iVivo - indice : 0,
  };
}
