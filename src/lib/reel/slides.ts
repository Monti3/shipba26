/**
 * Lado del estudio de la captura de slides para el reel «educativo» (ver `captura-iframe.ts`).
 * Mientras se graba, les pide cuadros a los iframes de la slide actual y se queda con el
 * último de cada slide. El compositor lo dibuja; si no hay cuadro, dibuja una ficha con los
 * datos de la slide.
 */

/** Lo que el reel necesita saber de la slide de la idea en curso. */
export type SlideDelReel = {
  id: string;
  /** Qué versión se ve: la base o la interactiva. */
  clase: "base" | "rica";
  tema: string;
  tipo: string;
  titulo: string;
  idea: string;
  puntos: string[];
};

export type CuadroDeSlide = {
  imagen: ImageBitmap;
  clase: string;
  sinDom: boolean;
  t: number;
  /** Borde de arriba y de abajo del contenido (0–1 del alto de la slide). */
  desde: number;
  hasta: number;
  /** Color de fondo de la slide, ya validado. */
  fondo: string;
  /** De qué slide es la imagen. */
  clave: string;
};
type Cuadro = CuadroDeSlide;

const CADA_PEDIDO_MS = 800;
/** Al cambiar de idea, cuánto se sostiene la slide anterior mientras la nueva manda su primer cuadro. */
const RELEVO_MS = 4000;

export class FuenteDeSlides {
  /** El último cuadro útil, de la slide que sea. */
  private ultimo: Cuadro | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private activa = false;
  private idActual = "";
  private cambioEn = 0;

  constructor(private actual: () => SlideDelReel | null) {}

  /** Empieza (o deja) de pedir cuadros. Sin pedidos, las slides dejan de capturar solas. */
  pedir(si: boolean) {
    if (si === this.activa) return;
    this.activa = si;
    if (si) {
      window.addEventListener("message", this.alMensaje);
      this.reloj = setInterval(this.avisar, CADA_PEDIDO_MS);
      this.avisar();
    } else this.soltar();
  }

  /**
   * Qué dibujar para esa slide: su último cuadro. Recién cambiada la idea,
   * mientras la slide nueva manda su primer cuadro, se sostiene el de la anterior (el último
   * cuadro útil): la mitad de abajo nunca parpadea. Null = no hay imagen (dibujar la ficha).
   */
  cuadroDe(slide: SlideDelReel, ahora: number): CuadroDeSlide | null {
    if (slide.id !== this.idActual) {
      this.idActual = slide.id;
      this.cambioEn = ahora;
      // La slide nueva ya está montada: se le pide ya, sin esperar al próximo pulso.
      this.avisar();
    }
    const c = this.ultimo;
    if (!c) return null;
    // De esta slide: vale aunque sea viejo (si dejó de mandar, la slide quieta sigue siendo la slide).
    if (c.clave === slide.id) return c;
    return ahora - this.cambioEn < RELEVO_MS ? c : null;
  }

  /** ¿La slide acaba de cambiar y su primer cuadro todavía puede estar en camino? */
  esperando(ahora: number): boolean {
    return ahora - this.cambioEn < RELEVO_MS;
  }

  cerrar() {
    this.activa = false;
    this.soltar();
    this.ultimo?.imagen.close();
    this.ultimo = null;
  }

  private soltar() {
    window.removeEventListener("message", this.alMensaje);
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
  }

  private marcos(): HTMLIFrameElement[] {
    return [...document.querySelectorAll<HTMLIFrameElement>("iframe[sandbox]")];
  }

  private avisar = () => {
    const s = this.actual();
    if (!s || !this.activa) return;
    // El iframe aislado tiene origen opaco: no se lo puede nombrar como destino. El mensaje
    // no lleva nada privado (un id de slide) y cada slide decide si es para ella.
    for (const m of this.marcos()) m.contentWindow?.postMessage({ lg: true, tipo: "captura", id: s.id, clase: s.clase }, "*");
  };

  private alMensaje = (e: MessageEvent) => {
    const d = e.data as { lg?: boolean; tipo?: string; token?: unknown; cuadro?: unknown; sinDom?: unknown; desde?: unknown; hasta?: unknown; fondo?: unknown } | null;
    if (!d || d.lg !== true || d.tipo !== "cuadro" || typeof d.token !== "string") return;
    const imagen = d.cuadro;
    if (!(imagen instanceof ImageBitmap)) return;
    // Solo de nuestras slides: origen opaco (sandbox) y ventana de un iframe que montamos.
    const propio = e.origin === "null" && this.marcos().some((m) => m.contentWindow === e.source);
    const [id, clase] = d.token.split(":");
    const s = this.actual();
    if (!propio || !s || id !== s.id || imagen.width > 1920 || imagen.height > 1080 || imagen.width < 16) return imagen.close();
    // Lo que viene de la slide es código generado: nada se usa sin validar.
    const numero = (v: unknown, def: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : def);
    const fondo = typeof d.fondo === "string" && /^rgba?\([\d., ]{5,40}\)$/.test(d.fondo) ? d.fondo : "#05060A";
    this.ultimo?.imagen.close();
    this.ultimo = { clave: id, imagen, clase, sinDom: d.sinDom === true, t: performance.now(), desde: numero(d.desde, 0), hasta: numero(d.hasta, 1), fondo };
  };
}
