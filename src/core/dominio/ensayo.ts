import { z } from "zod";
import { SegmentoSchema, type Segmento } from "./segmento";

/**
 * Sesión de ensayo del Motor V2 (/vivo?motor=v2): UNA fuente a la vez, un reloj y un registro de
 * finales. Reductor puro: el tiempo llega como argumento y los cambios afuera salen como efectos.
 *
 * - `epoch` sube cada vez que una fuente arranca, salta o se reinicia: cualquier frase o respuesta
 *   de una época anterior se descarta (promesas tardías, reconocimiento que todavía no se cerró).
 * - En pausa no se consume: los finales que llegan se guardan y se entregan al reanudar.
 * - Al terminar se drena UNA vez (espera limitada) y después no entra nada más.
 * - El registro es el JSON LG-26 de lo escuchado, con tiempos relativos al recorte y el offset aparte.
 */
export const FUENTES_ENSAYO = ["youtube", "micro", "archivo", "replay"] as const;
export type FuenteEnsayo = (typeof FUENTES_ENSAYO)[number];
export type EstadoFuente = "libre" | "preparando" | "escuchando" | "pausada" | "drenando" | "terminada" | "error";
/** Una pista compartida no es lo mismo que voz detectada. */
export type Senal = "sin-pista" | "pista-muda" | "voz";

export type FinalEnsayo = Segmento & { seq: number; epoch: number; recibidoMs: number };

export type EstadoEnsayo = {
  sesion: string;
  epoch: number;
  fuente: FuenteEnsayo | null;
  estado: EstadoFuente;
  /** Qué pasó, en una línea (permiso rechazado, autoplay bloqueado, fin de rango…). */
  aviso: string | null;
  /** Inicio del recorte en el original (ms). Los tiempos del registro son relativos a esto. */
  offsetMs: number;
  parcial: string;
  ultimaFrase: string;
  senal: Senal;
  finales: FinalEnsayo[];
  pendientes: FinalEnsayo[];
  seq: number;
  reinicios: number;
};

export type EventoEnsayo =
  | { tipo: "fuente/pedida"; fuente: FuenteEnsayo }
  | { tipo: "fuente/rechazada"; aviso: string }
  | { tipo: "fuente/activa"; offsetMs?: number; senal?: Senal }
  | { tipo: "fuente/pausada" }
  | { tipo: "fuente/reanudada" }
  /** Saltó el reproductor o cambió el rango: lo previo no se puede reconstruir, se reinicia desde ahí. */
  | { tipo: "fuente/salto"; aMs: number }
  | { tipo: "fuente/drenando" }
  | { tipo: "fuente/terminada"; aviso?: string }
  | { tipo: "voz/parcial"; epoch: number; texto: string }
  | { tipo: "voz/final"; epoch: number; segmento: Segmento; recibidoMs: number }
  | { tipo: "senal"; senal: Senal }
  | { tipo: "aviso"; aviso: string | null }
  | { tipo: "ensayo/reiniciado"; sesion: string };

export type EfectoEnsayo =
  | { tipo: "entregar"; final: FinalEnsayo }
  /** Volver a cero el tablero, el mundo y el director (nueva época). */
  | { tipo: "reiniciar-motor"; desdeMs: number }
  | { tipo: "drenar" }
  | { tipo: "soltar-recursos" };

export function ensayoInicial(sesion = "ensayo"): EstadoEnsayo {
  return {
    sesion,
    epoch: 0,
    fuente: null,
    estado: "libre",
    aviso: null,
    offsetMs: 0,
    parcial: "",
    ultimaFrase: "",
    senal: "sin-pista",
    finales: [],
    pendientes: [],
    seq: 0,
    reinicios: 0,
  };
}

export const fuenteOcupada = (e: Pick<EstadoEnsayo, "estado">) =>
  e.estado === "preparando" || e.estado === "escuchando" || e.estado === "pausada" || e.estado === "drenando";

type Salida = EstadoEnsayo | readonly [EstadoEnsayo, readonly EfectoEnsayo[]];

export function reducirEnsayo(e: EstadoEnsayo, ev: EventoEnsayo): Salida {
  switch (ev.tipo) {
    case "fuente/pedida":
      // Una sola fuente a la vez: mientras una está en uso, las otras quedan deshabilitadas.
      if (fuenteOcupada(e)) return e;
      return { ...e, fuente: ev.fuente, estado: "preparando", aviso: null };
    case "fuente/rechazada":
      if (e.estado !== "preparando") return e;
      return [{ ...e, estado: "error", aviso: ev.aviso, senal: "sin-pista" }, [{ tipo: "soltar-recursos" }]];
    case "fuente/activa": {
      if (e.estado !== "preparando") return e;
      const epoch = e.epoch + 1;
      return [
        {
          ...e,
          epoch,
          estado: "escuchando",
          offsetMs: ev.offsetMs ?? 0,
          senal: ev.senal ?? e.senal,
          finales: [],
          pendientes: [],
          parcial: "",
          ultimaFrase: "",
          seq: 0,
          aviso: null,
        },
        [{ tipo: "reiniciar-motor", desdeMs: 0 }],
      ];
    }
    case "fuente/pausada":
      return e.estado === "escuchando" ? { ...e, estado: "pausada" } : e;
    case "fuente/reanudada": {
      if (e.estado !== "pausada") return e;
      const efectos = e.pendientes.map((final) => ({ tipo: "entregar", final }) as const);
      return [{ ...e, estado: "escuchando", pendientes: [] }, efectos];
    }
    case "fuente/salto": {
      if (e.estado !== "escuchando" && e.estado !== "pausada") return e;
      // No se adelanta nada ni se mezcla con lo anterior: nueva época y reinicio explícito.
      return [
        {
          ...e,
          epoch: e.epoch + 1,
          pendientes: [],
          parcial: "",
          reinicios: e.reinicios + 1,
          aviso: `Reiniciado desde ${mmss(ev.aMs)}: lo anterior no se puede reconstruir.`,
        },
        [{ tipo: "reiniciar-motor", desdeMs: ev.aMs }],
      ];
    }
    case "fuente/drenando":
      if (e.estado !== "escuchando" && e.estado !== "pausada") return e;
      // Lo que quedó en pausa sale ahora, una sola vez.
      return [
        { ...e, estado: "drenando", pendientes: [] },
        [...e.pendientes.map((final) => ({ tipo: "entregar", final }) as const), { tipo: "drenar" }],
      ];
    case "fuente/terminada":
      if (!fuenteOcupada(e)) return e;
      return [
        { ...e, estado: "terminada", parcial: "", senal: "sin-pista", aviso: ev.aviso ?? e.aviso, pendientes: [] },
        [{ tipo: "soltar-recursos" }],
      ];
    case "voz/parcial":
      if (ev.epoch !== e.epoch || (e.estado !== "escuchando" && e.estado !== "pausada")) return e;
      return ev.texto === e.parcial ? e : { ...e, parcial: ev.texto };
    case "voz/final": {
      if (ev.epoch !== e.epoch) return e;
      if (e.estado !== "escuchando" && e.estado !== "pausada" && e.estado !== "drenando") return e;
      const s = SegmentoSchema.safeParse(ev.segmento);
      if (!s.success || !s.data.final || !s.data.text.trim()) return e;
      const final: FinalEnsayo = { ...s.data, seq: e.seq + 1, epoch: e.epoch, recibidoMs: ev.recibidoMs };
      const base = { ...e, seq: final.seq, finales: [...e.finales, final], ultimaFrase: final.text, parcial: "" };
      if (e.estado === "pausada") return { ...base, pendientes: [...e.pendientes, final] };
      return [base, [{ tipo: "entregar", final }]];
    }
    case "senal":
      return ev.senal === e.senal || !fuenteOcupada(e) ? e : { ...e, senal: ev.senal };
    case "aviso":
      return ev.aviso === e.aviso ? e : { ...e, aviso: ev.aviso };
    case "ensayo/reiniciado":
      if (fuenteOcupada(e)) return e;
      return [{ ...ensayoInicial(ev.sesion), epoch: e.epoch + 1 }, [{ tipo: "reiniciar-motor", desdeMs: 0 }]];
  }
}

export function mmss(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${String(m).padStart(2, "0")}:${r}`;
}

/** JSON LG-26 de lo escuchado: se reimporta con segmentosDesdeJson («formato propio»). */
export const RegistroEnsayoSchema = z.object({
  formato: z.literal("LG-26"),
  fuente: z.object({
    tipo: z.enum(FUENTES_ENSAYO),
    video: z.string().optional(),
    inicioS: z.number().nonnegative().optional(),
    finS: z.number().positive().nullable().optional(),
  }),
  /** Inicio del recorte en el original: los tiempos de `segmentos` son relativos a esto. */
  offsetMs: z.number().nonnegative(),
  segmentos: z.array(SegmentoSchema),
});
export type RegistroEnsayo = z.infer<typeof RegistroEnsayoSchema>;

export function registroDe(
  e: Pick<EstadoEnsayo, "finales" | "offsetMs" | "fuente">,
  fuente: Omit<RegistroEnsayo["fuente"], "tipo"> = {},
): RegistroEnsayo {
  return {
    formato: "LG-26",
    fuente: { tipo: e.fuente ?? "replay", ...fuente },
    offsetMs: e.offsetMs,
    segmentos: e.finales.map((f) => ({
      id: f.id,
      sessionId: f.sessionId,
      startMs: f.startMs,
      endMs: f.endMs,
      text: f.text,
      final: true,
      ...(f.words ? { words: f.words } : {}),
    })),
  };
}
