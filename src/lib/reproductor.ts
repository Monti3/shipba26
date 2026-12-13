import type { Segmento } from "./segmento";

/**
 * Reproduce una charla grabada y va «emitiendo» cada segmento cuando el audio
 * pasa por su final, como si lo estuviera transcribiendo en vivo.
 *
 * Para integrar el intérprete de audio en vivo alcanza con reemplazar esta
 * clase por algo que llame a `alSegmento` con cada `Segment` final.
 */
export class Reproductor {
  private idx = 0;
  private raf = 0;
  private audio: HTMLAudioElement | null = null;
  private terminado = false;
  // Reloj virtual (cuando no hay audio cargado).
  private base = 0;
  private inicio = 0;
  private corriendo = false;
  private velocidad = 1;

  constructor(
    private segmentos: Segmento[],
    private eventos: {
      alSegmento: (s: Segmento) => void;
      alTick: (tMs: number) => void;
      alTerminar: () => void;
    },
  ) {}

  get finalizado() { return this.terminado; }

  get duracionMs() {
    const fin = this.segmentos[this.segmentos.length - 1]?.endMs ?? 0;
    const audio = this.audio && Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
    return Math.max(fin, audio);
  }

  usarAudio(audio: HTMLAudioElement | null) {
    this.audio = audio;
  }

  tiempo(): number {
    if (this.audio) return this.audio.currentTime * 1000;
    return this.corriendo
      ? this.base + (performance.now() - this.inicio) * this.velocidad
      : this.base;
  }

  async play() {
    if (this.audio) {
      this.audio.playbackRate = this.velocidad;
      await this.audio.play();
    } else if (!this.corriendo) {
      this.inicio = performance.now();
      this.corriendo = true;
    }
    this.bucle();
  }

  pause() {
    cancelAnimationFrame(this.raf);
    if (this.audio) this.audio.pause();
    else if (this.corriendo) {
      this.base = this.tiempo();
      this.corriendo = false;
    }
  }

  setVelocidad(v: number) {
    if (!this.audio && this.corriendo) {
      this.base = this.tiempo();
      this.inicio = performance.now();
    }
    this.velocidad = v;
    if (this.audio) this.audio.playbackRate = v;
  }

  detener() {
    cancelAnimationFrame(this.raf);
    this.pause();
    if (this.audio) this.audio.currentTime = 0;
    this.base = 0;
    this.idx = 0;
    this.terminado = false;
  }

  private bucle = () => {
    cancelAnimationFrame(this.raf);
    const t = this.tiempo();
    while (this.idx < this.segmentos.length && this.segmentos[this.idx].endMs <= t) {
      this.eventos.alSegmento(this.segmentos[this.idx]);
      this.idx++;
    }
    this.eventos.alTick(t);
    const fin = this.idx >= this.segmentos.length && (this.audio ? this.audio.ended || t >= this.duracionMs : t >= this.duracionMs);
    if (fin && !this.terminado) {
      this.terminado = true;
      this.pause();
      this.eventos.alTerminar();
      return;
    }
    this.raf = requestAnimationFrame(this.bucle);
  };
}
