import {
  avanzarEncuadre,
  centradoDeSlide,
  disposicionReel,
  elegirCara,
  encuadreInicial,
  focoDeCara,
  hayJuego,
  recorteReel,
  tamanoReel,
  type DisposicionReel,
  type EstadoEncuadre,
  type FormatoReel,
  type Foco,
  type Tamano,
} from "@/core/dominio/encuadre";
import type { Palabra } from "@/core/dominio/segmento";
import {
  conFinal,
  conParcial,
  palabrasDePista,
  pistaVacia,
  podarPista,
  subtituloEn,
  trocearSubtitulos,
  type FragmentoSub,
  type PistaSub,
} from "@/core/dominio/subtitulos-reel";
import { crearDetectorDeCaras, type DetectorDeCaras } from "./caras";
import { FuenteDeSlides, type SlideDelReel } from "./slides";

/**
 * Arma el video del reel en un solo canvas 9:16: recorta la cámara siguiendo a la persona y
 * quema los subtítulos, el título de la idea y la marca. El canvas se graba con
 * `captureStream`; la cámara cruda nunca llega al archivo.
 *
 * Dos formatos (`disposicionReel`): «camara», el speaker a pantalla completa, y «educativo»,
 * el speaker arriba y la slide de la idea abajo, entera. La slide vive en un iframe aislado
 * que no se puede dibujar desde acá: manda sus propios cuadros (`FuenteDeSlides`). Si no
 * llegan, se dibuja una ficha con el título y los puntos.
 *
 * Rendimiento (celular): un canvas, un contexto, un dibujo por cuadro de video
 * (`requestVideoFrameCallback`), sin sombras difuminadas y con las medidas de texto en caché.
 * El detector de caras corre aparte, 5 veces por segundo, y solo si el recorte puede moverse.
 * El cuadro se dibuja sin espejar: el espejo de la vista previa es CSS.
 */

const CUADROS = 30;
const CADA_DETECCION_MS = 200;
const TITULO_MS = 2600;

type VideoConCuadros = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

type Renglon = { clave: string; fuente: string; anchos: number[]; espacio: number; total: number; alto: number };

export function compositorDisponible(): boolean {
  return typeof HTMLCanvasElement !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
}

export class CompositorReel {
  readonly tamano: Tamano;
  private lienzo: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private video: VideoConCuadros;
  private salida: MediaStream | null = null;
  private activo = true;
  private cuadro = 0;
  private conRvfc = false;
  private ultimoCuadro = 0;

  private encuadre: EstadoEncuadre = encuadreInicial();
  private medicion: Foco | null | undefined = undefined;
  private vioCara = false;
  private detector: DetectorDeCaras | null = null;
  private detectorPedido = false;
  private detectando = false;
  private relojDeteccion: ReturnType<typeof setInterval> | null = null;

  private pista: PistaSub = pistaVacia();
  private fragmentos: FragmentoSub[] = [];
  private sucia = false;
  private renglon: Renglon | null = null;
  private xSub: number | null = null;
  private fragmentoVisto = -1;
  private titulo: { renglones: string[]; desde: number } | null = null;
  private familia = "system-ui, sans-serif";
  private mono = "ui-monospace, monospace";
  private formato: FormatoReel = "camara";
  private ySlide = 0;
  private slideVista = "";
  private zonas: DisposicionReel;
  private slides: FuenteDeSlides | null = null;
  private slide: () => SlideDelReel | null = () => null;

  /** `fuente`: el tamaño real del cuadro de la cámara al empezar. La salida no cambia más. */
  private constructor(video: HTMLVideoElement, fuente: Tamano, liviano: boolean) {
    this.video = video;
    this.tamano = tamanoReel(fuente, liviano);
    this.lienzo = document.createElement("canvas");
    this.lienzo.width = this.tamano.ancho;
    this.lienzo.height = this.tamano.alto;
    // Sin canal alfa: el fondo siempre es video. Un solo contexto para toda la charla.
    this.ctx = this.lienzo.getContext("2d", { alpha: false })!;
    this.ctx.imageSmoothingQuality = "high";
    this.zonas = disposicionReel(this.tamano, this.formato);
    const raiz = getComputedStyle(document.documentElement);
    const css = raiz.getPropertyValue("--font-geologica").trim();
    if (css) this.familia = `${css}, system-ui, sans-serif`;
    const cssMono = raiz.getPropertyValue("--font-martian").trim();
    if (cssMono) this.mono = `${cssMono}, ui-monospace, monospace`;
    void document.fonts?.load(`200 40px ${this.familia}`).catch(() => {});
    void document.fonts?.load(`400 13px ${this.mono}`).catch(() => {});
    // La variable tiene todos los pesos, pero el navegador no la baja hasta que alguien la usa.
    void document.fonts?.load(`600 48px ${this.familia}`).catch(() => {});
    void document.fonts?.load(`500 24px ${this.familia}`).catch(() => {});
  }

  /** Espera el primer cuadro de la cámara (para conocer su tamaño real) y arranca a dibujar. */
  static async crear(
    stream: MediaStream,
    opciones: { liviano?: boolean; formato?: FormatoReel; slide?: () => SlideDelReel | null } = {},
  ): Promise<CompositorReel | null> {
    if (!compositorDisponible()) return null;
    const video = document.createElement("video") as VideoConCuadros;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    // En el documento (invisible): Safari no entrega cuadros de un <video> suelto.
    video.setAttribute("aria-hidden", "true");
    video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1";
    document.body.appendChild(video);
    video.srcObject = new MediaStream(stream.getVideoTracks());
    try {
      await video.play();
    } catch {}
    const listo = await new Promise<boolean>((resolver) => {
      if (video.videoWidth > 0) return resolver(true);
      const fin = (ok: boolean) => {
        clearTimeout(espera);
        video.removeEventListener("loadedmetadata", alCargar);
        video.removeEventListener("resize", alCargar);
        resolver(ok);
      };
      const alCargar = () => video.videoWidth > 0 && fin(true);
      const espera = setTimeout(() => fin(false), 4000);
      video.addEventListener("loadedmetadata", alCargar);
      video.addEventListener("resize", alCargar);
    });
    if (!listo) {
      video.remove();
      return null;
    }
    const c = new CompositorReel(video, { ancho: video.videoWidth, alto: video.videoHeight }, Boolean(opciones.liviano));
    if (opciones.slide) c.slide = opciones.slide;
    c.fijarFormato(opciones.formato ?? "camara");
    // Antes de grabar el primer cuadro, saber dónde está la persona (si no, el reel arranca
    // centrado y panea). Con el detector ya tibio son pocos milisegundos; si tarda, se sigue.
    await Promise.race([c.detectar(), new Promise((r) => setTimeout(r, 1500))]);
    c.dibujar();
    c.programar();
    c.relojDeteccion = setInterval(() => void c.detectar(), CADA_DETECCION_MS);
    return c;
  }

  /** Pista de video para grabar. Siempre la misma: el grabador corta tramos sin tocarla. */
  pistaDeVideo(): MediaStreamTrack {
    this.salida ??= this.lienzo.captureStream(CUADROS);
    return this.salida.getVideoTracks()[0];
  }

  /** Cambia el formato. El grabador lo llama entre tramos, para que cada reel sea de uno solo. */
  fijarFormato(formato: FormatoReel) {
    this.formato = formato;
    this.zonas = disposicionReel(this.tamano, formato);
    this.renglon = null;
    if (formato === "educativo") {
      this.slides ??= new FuenteDeSlides(() => this.slide());
      this.slides.pedir(true);
    } else this.slides?.pedir(false);
  }

  /** Cambia de cámara (frontal ↔ trasera) sin cortar la grabación. */
  usar(stream: MediaStream) {
    this.video.srcObject = new MediaStream(stream.getVideoTracks());
    void this.video.play().catch(() => {});
    this.encuadre = encuadreInicial();
    this.vioCara = false;
    this.medicion = undefined;
  }

  parcial(texto: string) {
    const previa = this.pista;
    this.pista = conParcial(previa, texto, performance.now());
    this.sucia ||= this.pista !== previa;
  }

  final(segmento: { text: string; startMs: number; endMs: number; words?: Palabra[] }) {
    const ahora = performance.now();
    this.pista = podarPista(conFinal(this.pista, segmento, ahora), ahora);
    this.sucia = true;
  }

  /** Muestra el título de la idea arriba, un par de segundos. */
  titular(texto: string) {
    const limpio = texto.trim();
    if (!limpio) return;
    const u = this.tamano.ancho / 720;
    this.ctx.font = `500 ${Math.round(32 * u)}px ${this.familia}`;
    this.titulo = { renglones: this.partir(limpio, this.tamano.ancho - 150 * u, 2), desde: performance.now() };
  }

  /** Foto chica del cuadro actual (JPEG), para la bandeja. */
  miniatura(ancho = 270): Promise<Blob | null> {
    const c = document.createElement("canvas");
    c.width = ancho;
    c.height = Math.round((ancho * this.tamano.alto) / this.tamano.ancho);
    c.getContext("2d")?.drawImage(this.lienzo, 0, 0, c.width, c.height);
    return new Promise((resolver) => c.toBlob(resolver, "image/jpeg", 0.82));
  }

  cerrar() {
    this.activo = false;
    if (this.relojDeteccion) clearInterval(this.relojDeteccion);
    if (this.conRvfc) this.video.cancelVideoFrameCallback?.(this.cuadro);
    else cancelAnimationFrame(this.cuadro);
    this.slides?.cerrar();
    this.salida?.getTracks().forEach((t) => t.stop());
    this.detector?.cerrar();
    this.video.srcObject = null;
    this.video.remove();
  }

  /* ------------------------- cuadro a cuadro ------------------------- */

  private programar() {
    if (!this.activo) return;
    const paso = () => {
      this.dibujar();
      this.programar();
    };
    // Un dibujo por cuadro nuevo de la cámara: ni más (batería) ni menos (saltos).
    if (this.video.requestVideoFrameCallback) {
      this.conRvfc = true;
      this.cuadro = this.video.requestVideoFrameCallback(paso);
    } else this.cuadro = requestAnimationFrame(paso);
  }

  private dibujar() {
    const { ctx, video } = this;
    const { ancho: W, alto: H } = this.tamano;
    const ahora = performance.now();
    const dt = this.ultimoCuadro ? ahora - this.ultimoCuadro : 0;
    this.ultimoCuadro = ahora;
    const fuente = { ancho: video.videoWidth, alto: video.videoHeight };
    if (fuente.ancho === 0 || fuente.alto === 0) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const medicion = this.medicion;
    this.medicion = undefined;
    // La primera vez que aparece la cara, el encuadre va directo: no se panea desde el centro.
    if (medicion && !this.vioCara) {
      this.vioCara = true;
      this.encuadre = encuadreInicial(medicion);
    } else this.encuadre = avanzarEncuadre(this.encuadre, medicion, dt);
    const z = this.zonas;
    const r = recorteReel(fuente, this.encuadre.foco, z.video.ancho / z.video.alto);
    ctx.drawImage(video, r.x, r.y, r.ancho, r.alto, z.video.x, z.video.y, z.video.ancho, z.video.alto);
    if (z.slide && z.pie) {
      this.dibujarSlide(ahora, z.slide);
      this.dibujarPie(z.pie);
    } else {
      this.dibujarMarca(40 * (W / 720), H * 0.07);
      this.dibujarTitulo(ahora);
    }
    this.dibujarSubtitulo(ahora, dt);
  }

  private async detectar() {
    const v = this.video;
    if (!this.activo || this.detectando || v.videoWidth === 0 || document.hidden) return;
    // Si la cámara ya tiene el aspecto de su zona (vertical 9:16 en «camara»), el recorte no
    // se mueve: no hay nada que buscar.
    if (!hayJuego({ ancho: v.videoWidth, alto: v.videoHeight }, this.zonas.video.ancho / this.zonas.video.alto)) return;
    this.detectando = true;
    try {
      if (!this.detectorPedido) {
        this.detectorPedido = true;
        this.detector = await crearDetectorDeCaras();
        if (!this.activo) this.detector?.cerrar();
      }
      if (!this.detector || !this.activo) return;
      const cara = elegirCara(await this.detector.detectar(v), this.vioCara ? this.encuadre.meta : null);
      this.medicion = cara ? focoDeCara(cara) : null;
    } catch {
      // Un cuadro que no se pudo leer no es grave: se intenta en el siguiente.
    } finally {
      this.detectando = false;
    }
  }

  /* ------------------------- texto ------------------------- */

  /** Zona segura: arriba y abajo quedan libres para la interfaz de las redes. */
  private dibujarSubtitulo(ahora: number, dt: number) {
    if (this.sucia) {
      this.sucia = false;
      this.fragmentos = trocearSubtitulos(palabrasDePista(this.pista));
    }
    const visible = subtituloEn(this.fragmentos, ahora);
    if (!visible) {
      this.xSub = null;
      return;
    }
    const { ctx } = this;
    const W = this.tamano.ancho;
    const u = W / 720;
    // Solo lo ya dicho: el fragmento crece palabra por palabra.
    const palabras = visible.fragmento.palabras.slice(0, visible.activa + 1);
    const g = this.medir(palabras.map((p) => p.w), u);
    ctx.font = g.fuente;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const entrada = Math.min(1, visible.edadMs / 140);
    const yCentro = this.zonas.subtituloY + (1 - entrada) * 12 * u;
    // El grupo se centra; al sumar una palabra se desliza a su lugar en vez de saltar.
    const meta = (W - g.total) / 2;
    const nuevo = this.xSub === null || this.fragmentoVisto !== visible.fragmento.startMs;
    this.fragmentoVisto = visible.fragmento.startMs;
    const x0 = nuevo ? meta : this.xSub! + (meta - this.xSub!) * (1 - Math.exp(-dt / 60));
    this.xSub = x0;
    const padX = 22 * u;
    const padY = 13 * u;
    ctx.globalAlpha = entrada;
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    this.caja(x0 - padX, yCentro - g.alto / 2 - padY, g.total + padX * 2, g.alto + padY * 2, 20 * u);
    let x = x0;
    for (let i = 0; i < palabras.length; i++) {
      ctx.fillStyle = i === palabras.length - 1 ? "#FFFFFF" : "rgba(255,255,255,0.6)";
      ctx.fillText(palabras[i].w, x, yCentro + 1.5 * u);
      x += g.anchos[i] + g.espacio;
    }
    ctx.globalAlpha = 1;
  }

  /** Medidas del renglón, en caché mientras no cambien las palabras. Si no entra, se achica. */
  private medir(palabras: string[], u: number): Renglon {
    const clave = palabras.join(" ");
    if (this.renglon?.clave === clave) return this.renglon;
    const maximo = this.tamano.ancho - 112 * u;
    let cuerpo = Math.round(54 * u);
    let anchos: number[] = [];
    let espacio = 0;
    let total = 0;
    for (let intento = 0; intento < 3; intento++) {
      this.ctx.font = `600 ${cuerpo}px ${this.familia}`;
      anchos = palabras.map((w) => this.ctx.measureText(w).width);
      espacio = cuerpo * 0.27;
      total = anchos.reduce((a, b) => a + b, 0) + espacio * (palabras.length - 1);
      if (total <= maximo) break;
      cuerpo = Math.max(Math.round(28 * u), Math.floor((cuerpo * maximo) / total));
    }
    this.renglon = { clave, fuente: `600 ${cuerpo}px ${this.familia}`, anchos, espacio, total, alto: Math.round(54 * u) * 1.05 };
    return this.renglon;
  }

  private dibujarTitulo(ahora: number) {
    const t = this.titulo;
    if (!t) return;
    const edad = ahora - t.desde;
    if (edad > TITULO_MS) {
      this.titulo = null;
      return;
    }
    const { ctx } = this;
    const { ancho: W, alto: H } = this.tamano;
    const u = W / 720;
    const alfa = Math.min(1, edad / 260, (TITULO_MS - edad) / 360);
    const cuerpo = Math.round(32 * u);
    const interlinea = cuerpo * 1.22;
    ctx.font = `500 ${cuerpo}px ${this.familia}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const ancho = Math.max(...t.renglones.map((r) => ctx.measureText(r).width));
    const alto = interlinea * t.renglones.length;
    const arriba = H * 0.125 + (1 - Math.min(1, edad / 260)) * -10 * u;
    ctx.globalAlpha = Math.max(0, alfa);
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    this.caja(W / 2 - ancho / 2 - 22 * u, arriba - 14 * u, ancho + 44 * u, alto + 28 * u, 20 * u);
    ctx.fillStyle = "#FFFFFF";
    t.renglones.forEach((r, i) => ctx.fillText(r, W / 2, arriba + interlinea * (i + 0.5) + 1 * u));
    ctx.globalAlpha = 1;
  }

  /** Marca chica arriba a la izquierda, con contorno oscuro para leerse sobre cualquier fondo. */
  private dibujarMarca(x: number, y: number, alinear: CanvasTextAlign = "left") {
    const { ctx } = this;
    const u = this.tamano.ancho / 720;
    ctx.font = `500 ${Math.round(21 * u)}px ${this.familia}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = alinear;
    ctx.lineJoin = "round";
    ctx.lineWidth = 4 * u;
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.strokeText("liveguide", x, y);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.fillText("liveguide", x, y);
  }

  /* ------------------------- formato educativo ------------------------- */

  /** La slide de la idea, entera: el último cuadro que mandó su iframe o, si no hay, una ficha. */
  private dibujarSlide(ahora: number, z: { x: number; y: number; ancho: number; alto: number }) {
    const { ctx } = this;
    const s = this.slide();
    const cuadro = s ? this.slides?.cuadroDe(s, ahora) : null;
    if (cuadro) {
      // El contenido de la slide, centrado en su mitad (las base arman todo arriba). Se
      // desliza hasta su lugar; el hueco que deja se pinta con el fondo de la slide.
      const meta = centradoDeSlide(cuadro.desde, cuadro.hasta) * z.alto;
      // (clave: la imagen que se ve; si es el relevo de la slide anterior, no se mueve.)
      this.ySlide = this.slideVista === cuadro.clave ? this.ySlide + (meta - this.ySlide) * 0.12 : meta;
      this.slideVista = cuadro.clave;
      ctx.save();
      ctx.beginPath();
      ctx.rect(z.x, z.y, z.ancho, z.alto);
      ctx.clip();
      ctx.fillStyle = cuadro.fondo;
      ctx.fillRect(z.x, z.y, z.ancho, z.alto);
      ctx.drawImage(cuadro.imagen, z.x, z.y + Math.round(this.ySlide), z.ancho, z.alto);
      ctx.restore();
      // Sin la capa de texto de la slide (Safari), el título lo pone el reel.
      if (cuadro.sinDom && s) this.dibujarFicha(s, z, true);
    } else {
      ctx.fillStyle = "#05060A";
      ctx.fillRect(z.x, z.y, z.ancho, z.alto);
      // La ficha es el último recurso (un navegador donde la slide no puede mandar cuadros):
      // mientras el primer cuadro está en camino se espera con el anillo.
      if (s && !this.slides?.esperando(ahora)) this.dibujarFicha(s, z, false);
      else this.dibujarEspera(ahora, z);
    }
    // Separación fina entre el speaker y la slide.
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(z.x, z.y, z.ancho, Math.max(1, Math.round(this.tamano.ancho / 720)));
  }

  /** Todavía no hay idea: el anillo punteado (= lo arma la IA) girando lento, en gris. */
  private dibujarEspera(ahora: number, z: { x: number; y: number; ancho: number; alto: number }) {
    const { ctx } = this;
    const u = this.tamano.ancho / 720;
    ctx.save();
    ctx.translate(z.x + z.ancho / 2, z.y + z.alto / 2);
    ctx.rotate((ahora / 6000) * Math.PI * 2);
    ctx.strokeStyle = "#6B7484";
    ctx.lineWidth = 1.5 * u;
    ctx.lineCap = "round";
    ctx.setLineDash([2.5 * u, 6 * u]);
    ctx.beginPath();
    ctx.arc(0, 0, 22 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#6B7484";
    ctx.beginPath();
    ctx.arc(0, 0, 3.5 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Slide dibujada a mano con sus datos: rótulo, título, idea y puntos numerados, centrada en su mitad. */
  private dibujarFicha(s: SlideDelReel, z: { x: number; y: number; ancho: number; alto: number }, soloTitulo: boolean) {
    const { ctx } = this;
    const u = this.tamano.ancho / 720;
    const x = z.x + 40 * u;
    const puntos = soloTitulo ? [] : s.puntos.slice(0, 4);
    const anchoTexto = (puntos.length ? z.ancho * 0.52 : z.ancho - 80 * u) - 40 * u;
    const cuerpo = Math.round((s.titulo.length > 30 ? 31 : 38) * u);
    const fTitulo = `200 ${cuerpo}px ${this.familia}`;
    const fIdea = `300 ${Math.round(18 * u)}px ${this.familia}`;
    const fMono = `400 ${Math.round(12 * u)}px ${this.mono}`;
    ctx.font = fTitulo;
    const titulo = this.partir(s.titulo, anchoTexto, 3);
    ctx.font = fIdea;
    const idea = !soloTitulo && s.idea ? this.partir(s.idea, anchoTexto, 3) : [];
    const altoTexto = 34 * u + titulo.length * cuerpo * 1.08 + (idea.length ? 12 * u + idea.length * 24 * u : 0);
    const paso = Math.min(74 * u, (z.alto - 96 * u) / Math.max(1, puntos.length));
    const alto = Math.max(altoTexto, puntos.length * paso - 30 * u);
    // Con la slide de fondo (Safari sin capa de texto) el título va arriba; sola, centrada.
    const arriba = soloTitulo ? z.y + 50 * u : z.y + (z.alto - alto) / 2;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    let y = arriba + 12 * u;
    ctx.font = fMono;
    ctx.fillStyle = "#6B7484";
    this.espaciado(`${1.8 * u}px`);
    ctx.fillText([s.tema, s.tipo].filter(Boolean).join(" · ").toUpperCase().slice(0, 44), x, y);
    this.espaciado("0px");
    ctx.font = fTitulo;
    ctx.fillStyle = "#F3F6F8";
    y += 22 * u;
    for (const r of titulo) ctx.fillText(r, x, (y += cuerpo * 1.08));
    if (idea.length) {
      ctx.font = fIdea;
      ctx.fillStyle = "#A3ACBA";
      y += 12 * u;
      for (const r of idea) ctx.fillText(r, x, (y += 24 * u));
    }
    if (!puntos.length) return;
    const xp = z.x + z.ancho * 0.56;
    const anchoPunto = z.x + z.ancho - 40 * u - xp;
    puntos.forEach((p, i) => {
      const yp = arriba + 20 * u + paso * i;
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(xp, yp - 20 * u, anchoPunto, Math.max(1, Math.round(u)));
      ctx.font = fMono;
      ctx.fillStyle = "#6B7484";
      ctx.fillText(String(i + 1).padStart(2, "0"), xp, yp + 8 * u);
      ctx.font = `400 ${Math.round(19 * u)}px ${this.familia}`;
      ctx.fillStyle = "#F3F6F8";
      this.partir(p, anchoPunto - 40 * u, 2).forEach((r, j) => ctx.fillText(r, xp + 40 * u, yp + 9 * u + j * 23 * u));
    });
  }

  /** Pie integrado a la slide (mismo negro, sin línea): título de la idea y marca, chicos. */
  private dibujarPie(z: { x: number; y: number; ancho: number; alto: number }) {
    const { ctx } = this;
    const u = this.tamano.ancho / 720;
    ctx.fillStyle = "#05060A";
    ctx.fillRect(z.x, z.y, z.ancho, z.alto);
    const y = z.y + z.alto * 0.4;
    ctx.textBaseline = "middle";
    ctx.font = `500 ${Math.round(16 * u)}px ${this.familia}`;
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.fillText("liveguide", z.x + z.ancho - 40 * u, y);
    const titulo = this.slide()?.titulo;
    if (!titulo) return;
    ctx.font = `400 ${Math.round(11 * u)}px ${this.mono}`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#6B7484";
    this.espaciado(`${1.4 * u}px`);
    ctx.fillText(this.partir(titulo.toUpperCase(), z.ancho - 230 * u, 1)[0], z.x + 40 * u, y);
    this.espaciado("0px");
  }

  /** `letterSpacing` del canvas (Chrome y Safari nuevos); donde no existe, no pasa nada. */
  private espaciado(valor: string) {
    (this.ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = valor;
  }

  private caja(x: number, y: number, ancho: number, alto: number, radio: number) {
    const { ctx } = this;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, ancho, alto, radio);
    else ctx.rect(x, y, ancho, alto);
    ctx.fill();
  }

  /** Parte un texto en renglones que entren en `maximo` (con la fuente ya puesta en el contexto). */
  private partir(texto: string, maximo: number, maxRenglones: number): string[] {
    const renglones: string[] = [];
    let actual = "";
    for (const w of texto.split(/\s+/)) {
      const prueba = actual ? `${actual} ${w}` : w;
      if (actual && this.ctx.measureText(prueba).width > maximo) {
        renglones.push(actual);
        actual = w;
      } else actual = prueba;
    }
    if (actual) renglones.push(actual);
    if (renglones.length <= maxRenglones) return renglones;
    const cortado = renglones.slice(0, maxRenglones);
    cortado[maxRenglones - 1] = `${cortado[maxRenglones - 1].replace(/[\s,.;:]+$/, "")}…`;
    return cortado;
  }
}
