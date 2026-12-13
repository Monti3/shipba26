/**
 * Encuadre del reel: de un cuadro de cámara cualquiera (horizontal en PC, vertical en
 * celular) sale siempre un recorte 9:16, sin bandas ni estirar. Reglas puras: el detector de
 * caras y el canvas viven en `src/lib/reel`.
 *
 * Todo en coordenadas del cuadro SIN espejar (como lo entrega la cámara): el espejo de la
 * vista previa es solo CSS, así que el reel nunca sale espejado.
 */

export type Tamano = { ancho: number; alto: number };
/** Rectángulo en píxeles de la fuente. */
export type Caja = { x: number; y: number; ancho: number; alto: number };
/** Punto normalizado (0–1) dentro del cuadro de la fuente. */
export type Foco = { x: number; y: number };

export const ASPECTO_REEL = 9 / 16;
/** Dónde queda la cara dentro del reel, de arriba hacia abajo (un poco sobre el centro). */
export const ALTURA_DE_LA_CARA = 0.4;
/** Sin cara: el centro, corrido apenas hacia arriba (las cabezas están arriba, no las rodillas). */
export const FOCO_SIN_CARA: Foco = { x: 0.5, y: ALTURA_DE_LA_CARA };

const acotar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Tamaño de salida: 1080×1920 solo si la fuente lo llena de verdad y el equipo aguanta;
 * si no, 720×1280 (un recorte de 405 px de ancho no mejora por inflarlo más).
 */
export function tamanoReel(fuente: Tamano, liviano = false): Tamano {
  const recorte = recorteReel(fuente, FOCO_SIN_CARA);
  return !liviano && recorte.ancho >= 1000 ? { ancho: 1080, alto: 1920 } : { ancho: 720, alto: 1280 };
}

/**
 * El recorte más grande con ese aspecto (9:16 si no se dice otro) que entra en la fuente,
 * puesto sobre el foco y sin salirse.
 * Fuente más ancha que el aspecto (PC): alto completo, se mueve en X siguiendo a la persona.
 * Fuente más alta (raro): ancho completo, la cara queda a `ALTURA_DE_LA_CARA`.
 */
export function recorteReel(fuente: Tamano, foco: Foco = FOCO_SIN_CARA, aspecto = ASPECTO_REEL): Caja {
  const { ancho: W, alto: H } = fuente;
  if (!(W > 0) || !(H > 0)) return { x: 0, y: 0, ancho: 0, alto: 0 };
  if (W / H >= aspecto) {
    const ancho = H * aspecto;
    return { x: acotar(foco.x * W - ancho / 2, 0, W - ancho), y: 0, ancho, alto: H };
  }
  const alto = W / aspecto;
  return { x: 0, y: acotar(foco.y * H - alto * ALTURA_DE_LA_CARA, 0, H - alto), ancho: W, alto };
}

/** ¿El recorte tiene para dónde moverse? Si la fuente ya es 9:16, no hace falta buscar caras. */
export function hayJuego(fuente: Tamano, aspecto = ASPECTO_REEL): boolean {
  const r = recorteReel(fuente, FOCO_SIN_CARA, aspecto);
  return fuente.ancho - r.ancho > 2 || fuente.alto - r.alto > 2;
}

/** Centro de una cara (caja normalizada 0–1). */
export const focoDeCara = (cara: Caja): Foco => ({ x: cara.x + cara.ancho / 2, y: cara.y + cara.alto / 2 });

/**
 * De varias caras, la del speaker: la que venimos siguiendo si sigue cerca; si no, la más
 * grande (la más cercana a la cámara). Evita saltar a alguien que pasa por atrás.
 */
export function elegirCara(caras: Caja[], previo: Foco | null): Caja | null {
  if (caras.length === 0) return null;
  const mayor = caras.reduce((a, b) => (b.ancho * b.alto > a.ancho * a.alto ? b : a));
  if (!previo) return mayor;
  const cerca = caras
    .map((c) => ({ c, d: Math.hypot(focoDeCara(c).x - previo.x, focoDeCara(c).y - previo.y) }))
    .sort((a, b) => a.d - b.d)[0];
  // La seguida gana salvo que la más grande sea claramente otra persona en primer plano.
  const areaCerca = cerca.c.ancho * cerca.c.alto;
  return cerca.d < 0.18 && areaCerca * 2.2 > mayor.ancho * mayor.alto ? cerca.c : mayor;
}

export type EstadoEncuadre = {
  /** Dónde está el encuadre ahora (lo que se dibuja). */
  foco: Foco;
  /** A dónde va. Solo cambia cuando la persona se corre de verdad. */
  meta: Foco;
  /** Tiempo sin ver una cara. */
  sinCaraMs: number;
};

export type OpcionesEncuadre = {
  /** Cuánto se tiene que correr la cara (fracción del cuadro) para mover el encuadre. */
  zonaMuerta: number;
  /** Constante de tiempo del paneo: a los `tauMs` recorrió el 63 % del camino. */
  tauMs: number;
  /** Sin cara durante este tiempo, el encuadre vuelve despacio al centro. */
  volverMs: number;
};

export const ENCUADRE: OpcionesEncuadre = { zonaMuerta: 0.045, tauMs: 420, volverMs: 4000 };

export const encuadreInicial = (foco: Foco = FOCO_SIN_CARA): EstadoEncuadre => ({ foco, meta: foco, sinCaraMs: 0 });

/**
 * Un paso del encuadre. `cara` es la detección de este momento, `undefined` si en este paso
 * no se midió (el detector corre más lento que el video) y `null` si se midió y no hay nadie.
 *
 * Dos frenos contra el temblor: la zona muerta (el detector tiembla unos píxeles aunque la
 * persona esté quieta) y el paneo exponencial (nunca salta: se desliza).
 */
export function avanzarEncuadre(
  e: EstadoEncuadre,
  cara: Foco | null | undefined,
  dtMs: number,
  o: OpcionesEncuadre = ENCUADRE,
): EstadoEncuadre {
  const dt = acotar(dtMs, 0, 1000);
  let { meta, sinCaraMs } = e;
  if (cara) {
    sinCaraMs = 0;
    if (Math.abs(cara.x - meta.x) > o.zonaMuerta || Math.abs(cara.y - meta.y) > o.zonaMuerta) meta = { x: acotar(cara.x, 0, 1), y: acotar(cara.y, 0, 1) };
  } else if (cara === null) {
    // El detector miró y no hay nadie: se sostiene el último encuadre un rato y después se
    // vuelve al centro. Sin medición (`undefined`) no se sabe nada: el tiempo no corre, así
    // un detector lento o trabado no hace que el encuadre abandone a la persona.
    sinCaraMs += dt;
    if (sinCaraMs > o.volverMs) meta = FOCO_SIN_CARA;
  }
  // Volver al centro es más lento que seguir a alguien: que no parezca un error.
  const tau = !cara && sinCaraMs > o.volverMs ? o.tauMs * 2.5 : o.tauMs;
  const k = 1 - Math.exp(-dt / tau);
  const foco = { x: e.foco.x + (meta.x - e.foco.x) * k, y: e.foco.y + (meta.y - e.foco.y) * k };
  return { foco, meta, sinCaraMs };
}

/* ------------------------- formatos ------------------------- */

/**
 * «camara»: el speaker a pantalla completa. «educativo»: el reel partido en dos, arriba el
 * speaker y abajo la slide de la idea, entera.
 */
export const FORMATOS_REEL = ["camara", "educativo"] as const;
export type FormatoReel = (typeof FORMATOS_REEL)[number];
export const FORMATO_REEL_POR_DEFECTO: FormatoReel = "educativo";
export const esFormatoReel = (v: unknown): v is FormatoReel => FORMATOS_REEL.includes(v as FormatoReel);

export type DisposicionReel = {
  /** Dónde va el speaker. */
  video: Caja;
  /** Dónde va la slide (16:9, entera). Null en «camara». */
  slide: Caja | null;
  /** Franja de abajo con el título de la idea y la marca. Null en «camara». */
  pie: Caja | null;
  /** Centro vertical del subtítulo quemado. */
  subtituloY: number;
};

/**
 * Dónde va cada cosa dentro del reel. En «educativo» la slide ocupa todo el ancho en 16:9 y
 * no llega al borde de abajo: queda un pie angosto con el título de la idea y la marca.
 */
export function disposicionReel(salida: Tamano, formato: FormatoReel): DisposicionReel {
  const { ancho: W, alto: H } = salida;
  if (formato === "camara") return { video: { x: 0, y: 0, ancho: W, alto: H }, slide: null, pie: null, subtituloY: Math.round(H * 0.705) };
  const altoSlide = Math.round((W * 9) / 16);
  const altoPie = Math.round(H * 0.05);
  const altoVideo = H - altoSlide - altoPie;
  return {
    video: { x: 0, y: 0, ancho: W, alto: altoVideo },
    slide: { x: 0, y: altoVideo, ancho: W, alto: altoSlide },
    pie: { x: 0, y: altoVideo + altoSlide, ancho: W, alto: altoPie },
    // Pegado a la línea divisoria: lejos de la cara, en el tercio de abajo del video.
    subtituloY: altoVideo - Math.round(W * 0.092),
  };
}

/**
 * Cuánto bajar (o subir) la imagen de la slide para que su contenido quede centrado en su
 * mitad del reel. Las slides base arman todo arriba y dejan aire abajo: sin esto parece que
 * sobra lugar. `desde`/`hasta` son el borde de arriba y de abajo del contenido (0–1 del alto
 * de la slide). Nunca corre tanto como para sacar contenido del cuadro.
 */
export function centradoDeSlide(desde: number, hasta: number): number {
  if (!(hasta > desde) || desde < 0 || hasta > 1) return 0;
  const corrimiento = 0.5 - (desde + hasta) / 2;
  return acotar(corrimiento, -desde, 1 - hasta);
}
