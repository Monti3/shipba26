import { parametrosImagen, type PedidoPortada, type RespuestaPortada } from "@/core/dominio/portada";

/**
 * Genera la imagen de fondo de la portada de un reel con la API de imágenes de OpenAI
 * (`POST /v1/images/generations`, respuesta en base64). Sin SDK, igual que `src/lib/openai.ts`.
 *
 * Devuelve la imagen SIN título: el título y la marca los compone el estudio en un canvas
 * (Geologica 500, la misma fuente de la app) y es el estudio quien sube la portada final.
 *
 * Modo simulado (`LIVEGUIDE_PORTADA_SIMULADA=1`): no llama a OpenAI; devuelve una imagen de
 * prueba generada acá (SVG). Sirve para probar el flujo entero sin clave ni costo.
 */

const URL_IMAGENES = "https://api.openai.com/v1/images/generations";

export class ErrorPortada extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: "sin_clave" | "proveedor" | "rechazo" | "vacia" | "tiempo",
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorPortada";
  }
}

export type ConfigPortada = {
  clave?: string;
  modelo?: string;
  calidad?: string;
  simulada?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
  ahora?: () => number;
};

export async function generarFondoPortada(p: PedidoPortada, c: ConfigPortada): Promise<RespuestaPortada> {
  const ahora = c.ahora ?? Date.now;
  const t0 = ahora();
  const cuerpo = parametrosImagen(p, { modelo: c.modelo, calidad: c.calidad });

  if (c.simulada) {
    return { imagen: imagenDePrueba(p.titulo, p.tipo), modelo: "simulado", ms: ahora() - t0, simulada: true };
  }
  if (!c.clave) {
    throw new ErrorPortada(501, "sin_clave", "Falta OPENAI_API_KEY: el reel queda con su cuadro como miniatura.");
  }

  let res: Response;
  try {
    res = await (c.fetch ?? fetch)(URL_IMAGENES, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.clave}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(c.timeoutMs ?? 90_000),
    });
  } catch (e) {
    const tiempo = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
    throw new ErrorPortada(504, "tiempo", tiempo ? "OpenAI tardó demasiado en generar la portada." : `No se pudo llegar a OpenAI: ${(e as Error).message}`);
  }

  if (!res.ok) {
    const detalle = await leerError(res);
    // 400 con moderation_blocked / content_policy: el contenido no pasó el filtro.
    const rechazo = res.status === 400 && /moderation|safety|content_policy/i.test(detalle);
    throw new ErrorPortada(rechazo ? 422 : 502, rechazo ? "rechazo" : "proveedor", `OpenAI ${res.status}: ${detalle}`);
  }

  const datos = (await res.json()) as { data?: { b64_json?: string }[]; output_format?: string };
  const b64 = datos.data?.[0]?.b64_json;
  if (!b64) throw new ErrorPortada(502, "vacia", "OpenAI no devolvió ninguna imagen.");
  const formato = datos.output_format ?? cuerpo.output_format;
  return { imagen: `data:image/${formato};base64,${b64}`, modelo: cuerpo.model, ms: ahora() - t0, simulada: false };
}

async function leerError(res: Response): Promise<string> {
  const texto = await res.text().catch(() => "");
  try {
    const j = JSON.parse(texto) as { error?: { message?: string; code?: string } };
    return [j.error?.code, j.error?.message].filter(Boolean).join(" · ").slice(0, 300) || texto.slice(0, 300);
  } catch {
    return texto.slice(0, 300);
  }
}

/* ------------------------- imagen de prueba (modo simulado) ------------------------- */

function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Una imagen editorial de mentira (SVG 1024×1536): fondo noche, una esfera iluminada y un
 * horizonte, con la paleta Ácido del contenido. Determinística por título.
 */
export function imagenDePrueba(titulo: string, tipo = ""): string {
  const h = hash(`${titulo}|${tipo}`);
  const paletas = [
    ["#D4FF3A", "#2EFFB0"],
    ["#00B2FF", "#2EFFB0"],
    ["#2EFFB0", "#062A4F"],
    ["#FF4D6D", "#00B2FF"],
  ];
  const [a, b] = paletas[h % paletas.length];
  const cx = 380 + (h % 280);
  const cy = 980 + ((h >> 8) % 160);
  const r = 190 + ((h >> 16) % 90);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536">
<defs>
<radialGradient id="luz" cx="${cx}" cy="${cy}" r="${r * 2.6}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${a}" stop-opacity="0.55"/><stop offset="0.45" stop-color="${b}" stop-opacity="0.18"/><stop offset="1" stop-color="#05060A" stop-opacity="0"/></radialGradient>
<radialGradient id="esfera" cx="${cx - r * 0.35}" cy="${cy - r * 0.4}" r="${r * 1.5}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#F3F6F8"/><stop offset="0.25" stop-color="${a}"/><stop offset="0.7" stop-color="${b}"/><stop offset="1" stop-color="#05060A"/></radialGradient>
<linearGradient id="suelo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B0E16"/><stop offset="1" stop-color="#05060A"/></linearGradient>
</defs>
<rect width="1024" height="1536" fill="#05060A"/>
<rect width="1024" height="1536" fill="url(#luz)"/>
<rect y="${cy + r * 0.9}" width="1024" height="${1536 - cy - r * 0.9}" fill="url(#suelo)"/>
<ellipse cx="${cx}" cy="${cy + r * 0.95}" rx="${r * 1.2}" ry="${r * 0.12}" fill="${a}" opacity="0.16"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#esfera)"/>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
