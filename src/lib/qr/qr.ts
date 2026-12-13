import QRCode from "qrcode";

/**
 * QR de entrada a la charla, pensado para proyectarse a 10–20 m.
 *
 * Decisiones (medidas en `qr.test.ts`):
 * - Corrección de errores Q (recupera ~25 %): alcanza para tapar el centro con el isotipo
 *   y deja margen para un proyector lavado, sin pasar a la versión siguiente del QR.
 *   A distancia manda el tamaño del módulo: H agrega módulos y se lee peor de lejos.
 * - Zona silenciosa de 4 módulos (la que pide la norma), dentro del propio dibujo.
 * - Módulos cuadrados, oscuros sobre blanco pleno. Nada de puntos redondos ni QR invertido.
 */

/** Alfabeto de los códigos de charla (sin I, L ni O). Igual que `nuevoCodigo` en `lib/publico`. */
export const LETRAS_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ";
const CODIGO_VALIDO = new RegExp(`^[${LETRAS_CODIGO}]{5}$`);

/** Devuelve el código en mayúsculas si es válido (5 letras del alfabeto), o null. */
export function normalizarCodigo(crudo: string | null | undefined): string | null {
  const c = (crudo ?? "").trim().toUpperCase();
  return CODIGO_VALIDO.test(c) ? c : null;
}

/** URL absoluta de la página del público. */
export function urlCharla(codigo: string, origen: string): string {
  return `${origen.replace(/\/+$/, "")}/s/${codigo}`;
}

/** La URL como se dicta: sin protocolo ni «www.». */
export function urlCorta(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/^www\./, "");
}

/** true si los celulares del público no van a poder abrir ese origen. */
export function origenLocal(origen: string): boolean {
  try {
    const h = new URL(origen).hostname;
    return h === "localhost" || h === "0.0.0.0" || h === "[::1]" || h.startsWith("127.");
  } catch {
    return true;
  }
}

export type NivelQr = "M" | "Q" | "H";

export const ZONA_SILENCIOSA = 4;
/** Tope del área que puede tapar el isotipo (fracción de los módulos). */
const AREA_ISOTIPO = 0.05;

export type GeometriaQr = {
  /** Módulos por lado, sin zona silenciosa. */
  modulos: number;
  /** Lado total del dibujo en módulos (con zona silenciosa): es el viewBox. */
  lado: number;
  version: number;
  nivel: NivelQr;
  /** Consulta de un módulo en coordenadas del QR (sin zona). Ya descuenta el hueco del isotipo. */
  oscuro: (x: number, y: number) => boolean;
  /** Path SVG de los módulos oscuros, en coordenadas del viewBox. */
  d: string;
  /** Hueco central para el isotipo, en coordenadas del viewBox. null si no entra. */
  isotipo: { x: number; y: number; lado: number } | null;
};

/**
 * Calcula el dibujo del QR. El isotipo solo se reserva con corrección Q o H y nunca
 * tapa más del 5 % de los módulos (con Q quedan ~2/3 de la corrección libres).
 */
export function geometriaQr(texto: string, opciones: { nivel?: NivelQr; isotipo?: boolean } = {}): GeometriaQr {
  const nivel = opciones.nivel ?? "Q";
  const qr = QRCode.create(texto, { errorCorrectionLevel: nivel });
  const n = qr.modules.size;
  const datos = qr.modules.data;

  let hueco = 0;
  if ((opciones.isotipo ?? true) && nivel !== "M") {
    hueco = Math.floor(Math.sqrt(AREA_ISOTIPO) * n);
    if (hueco % 2 === 0) hueco -= 1; // n es impar: hueco impar queda centrado en la grilla
    if (hueco < 5) hueco = 0;
  }
  const desde = (n - hueco) / 2;
  const enHueco = (x: number, y: number) => hueco > 0 && x >= desde && x < desde + hueco && y >= desde && y < desde + hueco;
  const oscuro = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && !enHueco(x, y) && Boolean(datos[y * n + x]);

  // Tramos horizontales: un solo path, sin costuras entre módulos vecinos.
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!oscuro(x, y)) continue;
      let fin = x;
      while (oscuro(fin + 1, y)) fin++;
      d += `M${x + ZONA_SILENCIOSA} ${y + ZONA_SILENCIOSA}h${fin - x + 1}v1h-${fin - x + 1}z`;
      x = fin;
    }
  }

  return {
    modulos: n,
    lado: n + ZONA_SILENCIOSA * 2,
    version: qr.version,
    nivel,
    oscuro,
    d,
    isotipo: hueco ? { x: desde + ZONA_SILENCIOSA, y: desde + ZONA_SILENCIOSA, lado: hueco } : null,
  };
}

export const COLOR_OSCURO = "#05060a";
export const COLOR_CLARO = "#ffffff";
/** Núcleo del isotipo: blanco, como toda la interfaz. */
export const COLOR_NUCLEO = "#f3f6f8";

/** Medidas del isotipo dentro de su hueco (anillo punteado + núcleo blanco sobre disco noche). */
export function medidasIsotipo(h: { x: number; y: number; lado: number }) {
  const r = h.lado / 2 - 0.45;
  return { cx: h.x + h.lado / 2, cy: h.y + h.lado / 2, disco: r, anillo: r * 0.66, nucleo: r * 0.3, trazo: r * 0.11 };
}

/** El mismo dibujo que renderiza `<QrCharla>`, como SVG suelto (descarga, pruebas, impresión). */
export function svgQr(g: GeometriaQr, px = 1024): string {
  let isotipo = "";
  if (g.isotipo) {
    const m = medidasIsotipo(g.isotipo);
    const paso = (2 * Math.PI * m.anillo) / 16;
    isotipo =
      `<circle cx="${m.cx}" cy="${m.cy}" r="${m.disco}" fill="${COLOR_OSCURO}"/>` +
      `<circle cx="${m.cx}" cy="${m.cy}" r="${m.anillo}" fill="none" stroke="${COLOR_CLARO}" stroke-width="${m.trazo}" stroke-dasharray="${paso * 0.45} ${paso * 0.55}"/>` +
      `<circle cx="${m.cx}" cy="${m.cy}" r="${m.nucleo}" fill="${COLOR_NUCLEO}"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${g.lado} ${g.lado}">` +
    `<rect width="${g.lado}" height="${g.lado}" fill="${COLOR_CLARO}"/>` +
    `<path d="${g.d}" fill="${COLOR_OSCURO}" shape-rendering="crispEdges"/>${isotipo}</svg>`
  );
}
