import type { FormatoReel } from "@/core/dominio/encuadre";
import type { Palabra } from "@/core/dominio/segmento";
import type { SlideDelReel } from "./reel/slides";
import { CompositorReel } from "./reel/compositor";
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
  /** Sin pista escucha el micrófono; con pista, ese audio (Chrome 135 o más nuevo). */
  start: (pista?: MediaStreamTrack) => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

/** Errores del reconocimiento que no se arreglan reintentando. */
const FALLAS_FATALES = new Set(["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"]);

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
      /** El reconocimiento no va a funcionar (permiso, micrófono ocupado, sin servicio): hay que escuchar por otro lado. */
      alFalla?: (codigo: string) => void;
    },
    private opciones: { movil?: boolean } = {},
  ) {}

  iniciar(t0 = performance.now(), pista?: MediaStreamTrack) {
    const arrancar = (r: SR) => (pista ? r.start(pista) : r.start());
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
    // En Android «continuous» no existe de verdad: cada sesión es una sola frase y, si se pide
    // continuo, repite los finales acumulados. Ahí va frase por frase y se relanza en `onend`.
    rec.continuous = !this.opciones.movil;
    rec.interimResults = true;
    // Chrome junta mucho texto en un solo resultado «parcial» que recién cierra al final.
    // Para que el motor reciba la charla de a poco, se «compromete» lo estable cada ~8
    // palabras (todo menos las últimas 3, que todavía pueden cambiar): ~3 s de habla.
    const comprometidas = new Map<number, number>();
    const emitir = (palabras: string[], cierra: boolean) => {
      if (!palabras.length) return;
      const texto = palabras.join(" ");
      const fin = performance.now() - this.t0;
      const inicio = Math.max(this.finUltimo, fin - palabras.length * 380);
      this.finUltimo = fin;
      this.eventos.alFinal({
        id: `vivo-${++this.n}`,
        sessionId: this.sessionId,
        startMs: Math.round(inicio),
        endMs: Math.round(fin),
        text: cierra && !/[.?!…]$/.test(texto) ? `${texto}.` : texto,
        final: true,
      });
    };
    rec.onresult = (e) => {
      let parcial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const palabras = r[0].transcript.trim().split(/\s+/).filter(Boolean);
        const ya = comprometidas.get(i) ?? 0;
        if (r.isFinal) {
          emitir(palabras.slice(ya), true);
          comprometidas.set(i, palabras.length);
        } else if (palabras.length - ya >= 8) {
          const corte = palabras.length - 3;
          emitir(palabras.slice(ya, corte), false);
          comprometidas.set(i, corte);
          parcial += `${palabras.slice(corte).join(" ")} `;
        } else parcial += `${palabras.slice(ya).join(" ")} `;
      }
      this.eventos.alParcial(parcial.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.eventos.alError(`Reconocimiento de voz: ${e.error}`);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") this.activo = false;
      if (FALLAS_FATALES.has(e.error)) this.eventos.alFalla?.(e.error);
    };
    // Chrome corta la escucha tras un silencio: se relanza mientras la transmisión siga.
    rec.onend = () => {
      comprometidas.clear();
      if (!this.activo) return;
      try {
        arrancar(rec);
      } catch {}
    };
    this.rec = rec;
    arrancar(rec);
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
  /** Primer cuadro del reel (JPEG, URL local), para la bandeja. */
  miniatura?: string;
  /** Cuadro del video: los reels armados por el compositor son siempre 9:16. */
  ancho?: number;
  alto?: number;
  formato?: FormatoReel;
};

function tipoGrabacion() {
  const opciones = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  return opciones.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Cuándo se saca la foto de la bandeja: con el título de la idea ya en pantalla. */
const MINIATURA_A_LOS_MS = 700;

/**
 * Graba el reel por tramos. `cortar` cierra el tramo actual como reel y arranca otro.
 *
 * Lo que se graba no es la cámara cruda sino el canvas del `CompositorReel` (9:16, encuadrado
 * en la persona, con subtítulos quemados) más el audio del micrófono. Si el navegador no puede
 * componer (sin `captureStream`), se graba la cámara tal cual, como antes.
 */
export class Grabador {
  private rec: MediaRecorder | null = null;
  private partes: Blob[] = [];
  private inicioTramo = 0;
  private titulo = "";
  private texto: string[] = [];
  private activo = false;
  private n = 0;
  private descartar = false;
  private compositor: CompositorReel | null = null;
  private miniatura: string | null = null;
  private esperaMiniatura: ReturnType<typeof setTimeout> | null = null;
  private tituloPendiente = "";
  readonly tipo = tipoGrabacion();

  constructor(
    private stream: MediaStream,
    private alReel: (r: ReelVivo) => void,
    private opciones: {
      /** Celular: salida 720×1280 aunque la cámara dé más. */
      liviano?: boolean;
      /** Formato elegido. Se lee al empezar cada tramo: un reel es entero de un formato. */
      formato?: () => FormatoReel;
      /** La slide de la idea en curso (formato «educativo»). */
      slide?: () => SlideDelReel | null;
    } = {},
  ) {}

  /**
   * Cambia la fuente (cámara frontal ↔ trasera) sin cortar la charla. Con compositor el reel
   * sigue de corrido con la cámara nueva; sin él (o si cambió el micrófono), el tramo en curso
   * se cierra con lo grabado hasta acá y el siguiente arranca con la fuente nueva.
   */
  cambiarStream(stream: MediaStream) {
    const mismoAudio = stream.getAudioTracks()[0]?.id === this.stream.getAudioTracks()[0]?.id;
    this.stream = stream;
    this.compositor?.usar(stream);
    if (this.compositor && mismoAudio) return;
    if (this.rec?.state !== "recording") return;
    // Un tramo de pocos segundos no es un reel: se descarta.
    this.descartar = performance.now() - this.inicioTramo < 6000;
    this.titulo = "";
    this.rec.stop();
  }

  iniciar() {
    this.activo = true;
    void CompositorReel.crear(this.stream, { liviano: this.opciones.liviano, formato: this.opciones.formato?.(), slide: this.opciones.slide })
      .catch(() => null)
      .then((c) => {
        if (!this.activo) return c?.cerrar();
        this.compositor = c;
        if (c && this.tituloPendiente) c.titular(this.tituloPendiente);
        this.nuevoTramo();
      });
  }

  /** Suma una frase al texto del tramo en curso y a los subtítulos quemados. */
  anotar(frase: string, segmento?: { startMs: number; endMs: number; words?: Palabra[] }) {
    this.texto.push(frase);
    const ahora = performance.now();
    this.compositor?.final({ text: frase, startMs: segmento?.startMs ?? ahora, endMs: segmento?.endMs ?? ahora, words: segmento?.words });
  }

  /** Texto todavía no confirmado: los subtítulos del reel lo muestran palabra por palabra. */
  parcial(texto: string) {
    this.compositor?.parcial(texto);
  }

  /** Título de la idea que empieza: aparece arriba un par de segundos. */
  titular(titulo: string) {
    this.tituloPendiente = titulo;
    this.compositor?.titular(titulo);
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
    } else this.soltar();
  }

  private soltar() {
    if (this.esperaMiniatura) clearTimeout(this.esperaMiniatura);
    this.compositor?.cerrar();
    this.compositor = null;
  }

  private fotografiar() {
    void this.compositor?.miniatura().then((foto) => {
      if (foto && !this.miniatura) this.miniatura = URL.createObjectURL(foto);
    });
  }

  private nuevoTramo() {
    const c = this.compositor;
    const formato = this.opciones.formato?.() ?? "camara";
    c?.fijarFormato(formato);
    const fuente = c ? new MediaStream([c.pistaDeVideo(), ...this.stream.getAudioTracks()]) : this.stream;
    // Texto fino sobre video: un poco más de caudal que el que elige el navegador solo.
    const caudal = c ? { videoBitsPerSecond: c.tamano.ancho >= 1080 ? 5_500_000 : 3_200_000, audioBitsPerSecond: 128_000 } : {};
    const rec = new MediaRecorder(fuente, { ...(this.tipo ? { mimeType: this.tipo } : {}), ...caudal });
    const partes: Blob[] = [];
    this.partes = partes;
    this.texto = [];
    this.miniatura = null;
    const inicio = performance.now();
    this.inicioTramo = inicio;
    if (this.esperaMiniatura) clearTimeout(this.esperaMiniatura);
    this.esperaMiniatura = setTimeout(() => this.fotografiar(), MINIATURA_A_LOS_MS);
    rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
    rec.onstop = () => {
      const tipo = rec.mimeType || this.tipo || "video/webm";
      const blob = new Blob(partes, { type: tipo });
      const descartar = this.descartar;
      this.descartar = false;
      if (blob.size > 0 && !descartar) {
        this.alReel({
          id: `reel-${++this.n}`,
          titulo: this.titulo || `Idea ${this.n}`,
          url: URL.createObjectURL(blob),
          tipo,
          duracionMs: Math.round(performance.now() - inicio),
          texto: this.texto.join(" "),
          blob,
          miniatura: this.miniatura ?? undefined,
          ancho: c?.tamano.ancho,
          alto: c?.tamano.alto,
          formato: c ? formato : undefined,
        });
      } else if (this.miniatura) URL.revokeObjectURL(this.miniatura);
      if (this.activo) this.nuevoTramo();
      else this.soltar();
    };
    rec.start(1000);
    this.rec = rec;
  }
}
