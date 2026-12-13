import { SegmentoSchema, type Segmento } from "./segmento";

export type EstadoPuenteLiveReels = "conectando" | "conectado" | "desconectado" | "error";

export type OpcionesPuenteLiveReels = {
  /** Callback llamado cada vez que llega una frase final validada con el contrato LG-26. */
  alSegmento: (segmento: Segmento) => void;
  /** Callback opcional para mostrar el estado de conexión en la UI. */
  alEstado?: (estado: EstadoPuenteLiveReels) => void;
  /** Reintentar automáticamente si el servidor de live-reels se reinicia (por defecto true). */
  reconectar?: boolean;
};

/**
 * Conecta el motor de diapositivas (LiveGuide / Monti) con la transcripción en vivo
 * emitida por `live-reels` (`http://127.0.0.1:8080` por defecto).
 *
 * Uso directo en el cliente (Next.js):
 * ```ts
 * const desconectar = conectarTranscriptLiveReels("http://127.0.0.1:8080", {
 *   alSegmento: (seg) => director.recibir(seg),
 * });
 * ```
 */
export function conectarTranscriptLiveReels(
  baseUrl = "http://127.0.0.1:8080",
  opciones: OpcionesPuenteLiveReels,
): () => void {
  const { alSegmento, alEstado, reconectar = true } = opciones;
  const vistos = new Set<string>();
  let cerrado = false;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanBase = baseUrl.replace(/\/+$/, "");
  const wsUrl = `${cleanBase.replace(/^http/i, "ws")}/ws/transcript`;

  const abrir = () => {
    if (cerrado) return;
    alEstado?.("conectando");
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      alEstado?.("error");
      programarReintento();
      return;
    }

    ws.onopen = () => {
      alEstado?.("conectado");
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = SegmentoSchema.safeParse(JSON.parse(String(ev.data)));
        if (!parsed.success) return;
        const seg = parsed.data;
        if (vistos.has(seg.id)) return;
        vistos.add(seg.id);
        alSegmento(seg);
      } catch {
        // Ignorar mensajes malformados
      }
    };

    ws.onerror = () => {
      alEstado?.("error");
    };

    ws.onclose = () => {
      ws = null;
      if (cerrado) {
        alEstado?.("desconectado");
        return;
      }
      alEstado?.("desconectado");
      programarReintento();
    };
  };

  const programarReintento = () => {
    if (!reconectar || cerrado) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(abrir, 2000);
  };

  abrir();

  return () => {
    cerrado = true;
    if (timer) clearTimeout(timer);
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignorar
      }
    }
  };
}
