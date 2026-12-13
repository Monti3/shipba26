/**
 * Fuente de cámara del estudio: de dónde sale la imagen (y el audio) que ven la vista previa
 * y el grabador de reels. Los consumidores reciben un `MediaStream` y no saben si viene de
 * la cámara de la PC o del celular emparejado.
 *
 * Reglas:
 * - Si hay video del celular y el speaker no pidió lo contrario, manda el celular.
 * - Si el celular se cae (o lo desconectan), vuelve sola a la cámara de la PC.
 * - El audio es el micrófono de la PC, salvo que se elija el del celular y esté llegando.
 * - Cada cambio entrega un stream nuevo: quien graba cierra el tramo y arranca otro.
 */

export type OrigenCamara = "local" | "celular";

/** Lo mínimo de una pista que hace falta acá (así se prueba sin navegador). */
type Pista = { kind: string; readyState: string };
type Flujo = { getVideoTracks(): Pista[]; getAudioTracks(): Pista[] };

export type CambioFuente<F> = {
  stream: F | null;
  /** De dónde sale el video. */
  origen: OrigenCamara;
  /** De dónde sale el audio. */
  audio: OrigenCamara;
  cambioVideo: boolean;
  cambioAudio: boolean;
};

export class FuenteCamara<F extends Flujo = MediaStream> {
  private local: F | null = null;
  private celular: F | null = null;
  private preferida: OrigenCamara = "celular";
  private audioCelular = false;
  private salida: F | null = null;
  private video: Pista | null = null;
  private audio: Pista | null = null;
  private oyentes = new Set<(c: CambioFuente<F>) => void>();

  constructor(private crear: (pistas: Pista[]) => F = (pistas) => new MediaStream(pistas as MediaStreamTrack[]) as unknown as F) {}

  /** La cámara y el micrófono de la PC (o null si todavía no hay permiso). */
  ponerLocal(s: F | null) {
    this.local = s;
    this.recomponer();
  }

  /** El video que llega del celular, o null cuando se corta o se desconecta. */
  ponerCelular(s: F | null) {
    this.celular = s;
    // Un celular recién conectado manda: para eso lo emparejaron.
    if (s) this.preferida = "celular";
    this.recomponer();
  }

  /** Cambio en caliente: el speaker elige qué cámara sale. */
  preferir(origen: OrigenCamara) {
    this.preferida = origen;
    this.recomponer();
  }

  /** Usar (o no) el micrófono del celular cuando está conectado. */
  usarAudioCelular(si: boolean) {
    this.audioCelular = si;
    this.recomponer();
  }

  hayCelular(): boolean {
    return Boolean(viva(this.celular?.getVideoTracks()[0]));
  }

  origen(): OrigenCamara {
    return this.preferida === "celular" && this.hayCelular() ? "celular" : "local";
  }

  origenAudio(): OrigenCamara {
    return this.audioCelular && this.origen() === "celular" && viva(this.celular?.getAudioTracks()[0]) ? "celular" : "local";
  }

  stream(): F | null {
    return this.salida;
  }

  suscribir(oyente: (c: CambioFuente<F>) => void): () => void {
    this.oyentes.add(oyente);
    return () => void this.oyentes.delete(oyente);
  }

  private recomponer() {
    const origen = this.origen();
    const audioDe = this.origenAudio();
    const video = viva((origen === "celular" ? this.celular : this.local)?.getVideoTracks()[0]) ?? null;
    const audio = viva((audioDe === "celular" ? this.celular : this.local)?.getAudioTracks()[0]) ?? null;
    const cambioVideo = video !== this.video;
    const cambioAudio = audio !== this.audio;
    if (!cambioVideo && !cambioAudio) return;
    this.video = video;
    this.audio = audio;
    const pistas = [video, audio].filter((p): p is Pista => p !== null);
    this.salida = pistas.length ? this.crear(pistas) : null;
    const cambio: CambioFuente<F> = { stream: this.salida, origen, audio: audioDe, cambioVideo, cambioAudio };
    for (const oyente of this.oyentes) oyente(cambio);
  }
}

function viva(pista: Pista | undefined): Pista | undefined {
  return pista && pista.readyState !== "ended" ? pista : undefined;
}
