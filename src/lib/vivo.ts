import type { Segmento } from "./segmento";

/**
 * Transmisión en vivo desde el navegador:
 * - Subtítulos con el reconocimiento de voz del navegador (Chrome): parciales en
 *   menos de medio segundo y frases finales que se mandan al director como `Segmento`.
 * - Grabación de la cámara por tramos: cada vez que se cierra una idea se corta
 *   el archivo y ese tramo es un reel (sin editar video).
 */

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function reconocimientoDisponible() {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export class Subtitulador {
  private rec: SR | null = null;
  private activo = false;
  private t0 = 0;
  private finUltimo = 0;
  private n = 0;

  constructor(
    private sessionId: string,
    private eventos: {
      alParcial: (texto: string) => void;
      alFinal: (s: Segmento) => void;
      alError: (mensaje: string) => void;
    },
  ) {}

  iniciar(t0 = performance.now()) {
    const w = window as unknown as Record<string, new () => SR>;
    const Clase = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Clase) {
      this.eventos.alError("Este navegador no tiene reconocimiento de voz. Usá Chrome.");
      return;
    }
    this.t0 = t0;
    this.finUltimo = 0;
    this.activo = true;
    const rec = new Clase();
    rec.lang = "es-AR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let parcial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const texto = r[0].transcript.trim();
        if (!texto) continue;
        if (r.isFinal) {
          const fin = performance.now() - this.t0;
          const inicio = Math.max(this.finUltimo, fin - texto.split(/\s+/).length * 380);
          this.finUltimo = fin;
          this.eventos.alFinal({
            id: `vivo-${++this.n}`,
            sessionId: this.sessionId,
            startMs: Math.round(inicio),
            endMs: Math.round(fin),
            text: /[.?!…]$/.test(texto) ? texto : `${texto}.`,
            final: true,
          });
        } else parcial += `${texto} `;
      }
      this.eventos.alParcial(parcial.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.eventos.alError(`Reconocimiento de voz: ${e.error}`);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") this.activo = false;
    };
    // Chrome corta la escucha tras un silencio: se relanza mientras la transmisión siga.
    rec.onend = () => {
      if (!this.activo) return;
      try {
        rec.start();
      } catch {}
    };
    this.rec = rec;
    rec.start();
  }

  detener() {
    this.activo = false;
    this.rec?.stop();
    this.rec = null;
    this.eventos.alParcial("");
  }

  /** Milisegundos desde que empezó la transmisión. */
  tiempo() {
    return this.activo ? performance.now() - this.t0 : 0;
  }
}

export type ReelVivo = {
  id: string;
  titulo: string;
  url: string;
  tipo: string;
  duracionMs: number;
  texto: string;
  /** El video, para subirlo al público (Supabase Storage). */
  blob: Blob;
};

function tipoGrabacion() {
  const opciones = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  return opciones.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Graba la cámara por tramos. `cortar` cierra el tramo actual como reel y arranca otro. */
export class Grabador {
  private rec: MediaRecorder | null = null;
  private partes: Blob[] = [];
  private inicioTramo = 0;
  private titulo = "";
  private texto: string[] = [];
  private activo = false;
  private n = 0;
  readonly tipo = tipoGrabacion();

  constructor(
    private stream: MediaStream,
    private alReel: (r: ReelVivo) => void,
  ) {}

  iniciar() {
    this.activo = true;
    this.nuevoTramo();
  }

  /** Suma una frase al texto del tramo en curso (subtítulos del reel). */
  anotar(frase: string) {
    this.texto.push(frase);
  }

  /** Cierra el tramo actual. Si duró menos de `minimoMs`, se sigue grabando. */
  cortar(titulo: string, minimoMs = 6000) {
    if (!this.rec || this.rec.state !== "recording") return false;
    if (performance.now() - this.inicioTramo < minimoMs) return false;
    this.titulo = titulo;
    this.rec.stop();
    return true;
  }

  detener(titulo = "Cierre") {
    this.activo = false;
    if (this.rec?.state === "recording") {
      this.titulo = titulo;
      this.rec.stop();
    }
  }

  private nuevoTramo() {
    const rec = new MediaRecorder(this.stream, this.tipo ? { mimeType: this.tipo } : undefined);
    this.partes = [];
    this.texto = [];
    this.inicioTramo = performance.now();
    rec.ondataavailable = (e) => e.data.size && this.partes.push(e.data);
    rec.onstop = () => {
      const tipo = rec.mimeType || this.tipo || "video/webm";
      const blob = new Blob(this.partes, { type: tipo });
      if (blob.size > 0) {
        this.alReel({
          id: `reel-${++this.n}`,
          titulo: this.titulo || `Idea ${this.n}`,
          url: URL.createObjectURL(blob),
          tipo,
          duracionMs: Math.round(performance.now() - this.inicioTramo),
          texto: this.texto.join(" "),
          blob,
        });
      }
      if (this.activo) this.nuevoTramo();
    };
    rec.start(1000);
    this.rec = rec;
  }
}
