import { crearStore } from "../store";
import {
  inicioVisual,
  faseEn,
  esMotor,
  esCanal,
  conEvidencia,
  type FotoVisual,
  type Intencion,
} from "../dominio/visual";
import type { Transicion } from "../dominio/transicion";
export type EventoVisual =
  | { tipo: "inicio" }
  | {
      tipo: "lectura";
      orden: unknown;
      nuevo: string;
      nueva: boolean;
      seq: number;
      epoch: number;
      /**
       * Solo V2: la transición editorial ya clasificada. Sin ella (escena=1 de Codex) una «nueva» sin
       * visual sale del mundo. Con ella: «continua» y «pagina» conservan objeto, fase y cámara;
       * «idea» sin visual sale; «tema» libera el mundo previo (sube `mundo`) aunque traiga visual.
       */
      transicion?: Transicion;
    };
type Evento = EventoVisual;
/** `mundo` cuenta los mundos liberados: el host 3D se vuelve a montar cuando cambia (solo V2). */
export type EstadoVisual = { foto: FotoVisual; seq: number; mundo?: number };
type Estado = EstadoVisual;
export function aplicarOrden(f: FotoVisual, i: Intencion, ahora: number): FotoVisual {
  const a = i.accion,
    v = i.valor;
  const s = { ...f };
  switch (a) {
    case "mapa":
      if (!i.mapa) return f;
      s.plano = "mapa";
      s.mapa = JSON.stringify(f.mapa) === JSON.stringify(i.mapa) ? f.mapa : i.mapa;
      break;
    case "salir":
      s.plano = null;
      break;
    case "volver":
      s.plano = f.previo;
      break;
    case "abrir":
    case "cerrar":
    case "demostrar":
      if (!esCanal(f.plano)) s.plano = "canal";
      s.abierto = a !== "cerrar";
      s.ciclo = a === "demostrar";
      break;
    case "detener":
    case "invertir":
    case "velocidad":
    case "radio":
    case "reanudar":
      if (!esMotor(f.plano)) return f;
      if (a === "radio") {
        if (v === null || v < 0.2 || v > 1.3) return f;
        s.radio = v;
      } else if (a === "detener") s.velocidad = 0;
      else {
        if (a === "velocidad" && (v === null || v <= 0 || v > 4)) return f;
        s.giro = a === "invertir" ? -f.giro : a === "velocidad" ? Math.sign(f.giro) * v! : f.giro;
        s.velocidad = s.giro;
      }
      break;
    case "capas":
      if (v !== null && (!Number.isInteger(v) || v < 1 || v > 10)) return f;
      s.capas = v ?? f.capas;
      s.plano = a;
      break;
    case "reducir":
      if (v !== null && (v <= 1 || v > 1e9)) return f;
      s.factor = v ?? 10;
      s.plano = a;
      break;
    default:
      s.plano = a;
  }
  if (s.plano !== "mapa" && s.previo !== "mapa" && f.plano !== "mapa") delete s.mapa;
  if (s.plano !== f.plano) {
    s.previo = f.plano;
    if (!esCanal(s.plano)) s.ciclo = false;
    if (s.plano === "humano") s.factor = 1;
  }
  if (Object.keys(s).every((k) => s[k as keyof FotoVisual] === f[k as keyof FotoVisual])) return f;
  return { ...s, rev: f.rev + 1, desde: ahora, fase: esMotor(f.plano) ? faseEn(f, ahora) : 0 };
}
const SALIR = { accion: "salir", certeza: 1, valor: null, evidencia: "" } as const;
export function reducirVisual(e: Estado, ev: Evento, ahora: number): Estado {
  if (ev.tipo === "inicio")
    return { foto: inicioVisual(Math.max(e.foto.epoch + 1, ahora)), seq: 0, ...(e.mundo !== undefined ? { mundo: e.mundo + 1 } : {}) };
  if (ev.epoch !== e.foto.epoch || ev.seq <= e.seq) return e;
  const i = conEvidencia(ev.orden, ev.nuevo);
  if (ev.transicion) {
    const t = ev.transicion;
    const mundo = e.mundo ?? 0;
    if (t === "tema") {
      const libre = e.foto.plano ? aplicarOrden(e.foto, SALIR, ahora) : e.foto;
      return { foto: i ? aplicarOrden(libre, i, ahora) : libre, seq: ev.seq, mundo: e.foto.plano ? mundo + 1 : mundo };
    }
    const foto = i ? aplicarOrden(e.foto, i, ahora) : t === "idea" && e.foto.plano ? aplicarOrden(e.foto, SALIR, ahora) : e.foto;
    return { foto, seq: ev.seq, mundo };
  }
  const foto = i
    ? aplicarOrden(e.foto, i, ahora)
    : ev.nueva && e.foto.plano
      ? aplicarOrden(e.foto, { accion: "salir", certeza: 1, valor: null, evidencia: "" }, ahora)
      : e.foto;
  return { foto, seq: ev.seq };
}
export const crearVisual = () => crearStore<Estado, Evento>(reducirVisual, { foto: inicioVisual(), seq: 0 });
/** Store del ensayo V2: igual, pero cuenta los mundos liberados por cambio de tema. */
export const crearVisualV2 = () => crearStore<Estado, Evento>(reducirVisual, { foto: inicioVisual(), seq: 0, mundo: 0 });
