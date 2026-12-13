"use client";

import { useSyncExternalStore } from "react";
import {
  disponerTitulo,
  EXTRACTO_MAX,
  LIENZO_PORTADA,
  recorteCubrir,
  RespuestaPortadaSchema,
  type EntradaPortada,
} from "@/core/dominio/portada";
import { BUCKET_CLIPS, supabase } from "./publico";

/**
 * Portadas de los reels: pide la imagen a /api/portada, le superpone el título (Geologica 500
 * blanco + marca «liveguide») en un canvas 1080×1920 y la sube a Storage
 * (`clips/portadas/<codigo>/<reel>-<t>.webp`). Todo en segundo plano: nunca frena el corte
 * ni la subida del video. Si algo falla, el reel sigue con su cuadro como miniatura.
 *
 * Estado por reel en una caché de módulo (no en refs de componentes):
 * `usePortada(id)` para dibujar, `alPortadaLista(fn)` para persistir `miniatura_url`.
 */

/**
 * Lo mínimo de un reel para su portada. `ReelVivo` ya cumple (ojo: su `tipo` es el MIME del
 * video, por eso el tipo de la slide va en `tipoSlide` o en `slide.tipo`).
 */
export type ReelParaPortada = {
  id: string;
  titulo: string;
  texto?: string;
  tema?: string;
  tipoSlide?: string;
  slide?: { tema?: string; tipo?: string } | null;
};

export type EstadoPortada =
  | { estado: "generando"; desde: number; /** La portada que había (al rehacer): se sigue mostrando. */ anterior: string | null }
  | { estado: "lista"; url: string; publica: boolean; modelo: string; simulada: boolean }
  | { estado: "error"; mensaje: string; codigo?: string };

export type OpcionesPortada = {
  /** Código de la charla: si está (y hay Supabase), la portada se sube y la URL es pública. */
  codigo?: string | null;
  /** Rehacer aunque ya haya una (o una en curso). */
  forzar?: boolean;
};

const estados = new Map<string, EstadoPortada>();
const versiones = new Map<string, number>();
/** Global y creciente: una respuesta tardía de otra charla (mismo id de reel) nunca pasa por vigente. */
let secuencia = 0;
const oyentes = new Set<() => void>();
const alListas = new Set<(reelId: string, url: string, info: { publica: boolean }) => void>();

function fijar(id: string, e: EstadoPortada) {
  const viejo = urlLocal(estados.get(id));
  if (viejo && viejo !== urlLocal(e) && !(e.estado === "generando" && e.anterior === viejo)) URL.revokeObjectURL(viejo);
  estados.set(id, e);
  for (const f of oyentes) f();
}

/** URL `blob:` que hay que liberar a mano (lista local, o la anterior mientras se rehace). */
function urlLocal(e: EstadoPortada | undefined): string | null {
  const u = e?.estado === "lista" ? e.url : e?.estado === "generando" ? e.anterior : null;
  return u?.startsWith("blob:") ? u : null;
}

export const estadoPortada = (id: string): EstadoPortada | null => estados.get(id) ?? null;

/** URL de la portada lista (pública si se subió; `blob:` si quedó local), o null. */
export function urlPortada(id: string): string | null {
  const e = estados.get(id);
  return e?.estado === "lista" ? e.url : null;
}

export function suscribirPortadas(f: () => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

/**
 * Para la persistencia (tabla `reels.miniatura_url`): avisa cada vez que una portada queda
 * lista. Solo conviene guardar las `publica: true` (las `blob:` mueren con la pestaña).
 */
export function alPortadaLista(f: (reelId: string, url: string, info: { publica: boolean }) => void): () => void {
  alListas.add(f);
  return () => alListas.delete(f);
}

export function usePortada(id: string): EstadoPortada | null {
  return useSyncExternalStore(
    suscribirPortadas,
    () => estados.get(id) ?? null,
    () => null,
  );
}

/** Los primeros ~600 caracteres de lo dicho: es donde se plantea la idea del tramo. */
export const extractoDe = (texto = "") => texto.replace(/\s+/g, " ").trim().slice(0, EXTRACTO_MAX);

/**
 * Pide la portada de un reel. Asíncrona, idempotente (caché por reel) y nunca tira:
 * el resultado también queda en `estadoPortada(id)`.
 */
export async function pedirPortada(reel: ReelParaPortada, opciones: OpcionesPortada = {}): Promise<EstadoPortada> {
  const actual = estados.get(reel.id);
  if (actual && !opciones.forzar && actual.estado !== "error") return actual;

  const version = ++secuencia;
  versiones.set(reel.id, version);
  const vigente = () => versiones.get(reel.id) === version;
  const previa = actual?.estado === "lista" ? actual.url : actual?.estado === "generando" ? actual.anterior : null;
  fijar(reel.id, { estado: "generando", desde: Date.now(), anterior: previa });

  let final: EstadoPortada;
  try {
    const cuerpo: EntradaPortada = {
      titulo: reel.titulo.slice(0, 160),
      tema: (reel.tema ?? reel.slide?.tema ?? "").slice(0, 80),
      tipo: (reel.tipoSlide ?? reel.slide?.tipo ?? "").slice(0, 40),
      extracto: extractoDe(reel.texto),
      formato: "9:16",
    };
    const res = await fetch("/api/portada", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const d = (datos ?? {}) as { error?: string; codigo?: string };
      throw Object.assign(new Error(d.error ?? `La portada falló (${res.status})`), { codigo: d.codigo });
    }
    const r = RespuestaPortadaSchema.parse(datos);
    const blob = await componerPortada(r.imagen, reel.titulo);
    const subida = opciones.codigo ? await subirPortada(blob, opciones.codigo, reel.id) : null;
    final = {
      estado: "lista",
      url: subida ?? URL.createObjectURL(blob),
      publica: Boolean(subida),
      modelo: r.modelo,
      simulada: r.simulada,
    };
  } catch (e) {
    final = { estado: "error", mensaje: (e as Error).message, codigo: (e as { codigo?: string }).codigo };
  }

  if (!vigente()) {
    if (final.estado === "lista" && !final.publica) URL.revokeObjectURL(final.url);
    return estados.get(reel.id) ?? final;
  }
  // Rehacer que falla: vuelve la portada que había (el error queda en el valor devuelto).
  if (final.estado === "error" && actual?.estado === "lista") {
    fijar(reel.id, actual);
    return final;
  }
  fijar(reel.id, final);
  if (final.estado === "lista") for (const f of alListas) f(reel.id, final.url, { publica: final.publica });
  return final;
}

/** Olvida las portadas (al empezar otra charla). */
export function limpiarPortadas() {
  for (const e of estados.values()) {
    const u = urlLocal(e);
    if (u) URL.revokeObjectURL(u);
  }
  estados.clear();
  versiones.clear();
  for (const f of oyentes) f();
}

/* ------------------------- composición ------------------------- */

function familia(variable: string, respaldo: string) {
  const v = typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue(variable).trim() : "";
  return v || respaldo;
}

/**
 * Imagen + título → portada 1080×1920 (webp; png donde el navegador no sabe webp).
 * El título va en Geologica 500 blanco sobre un velo oscuro arriba; la marca, en Martian Mono
 * chica con el anillo punteado de «generado por IA».
 */
export async function componerPortada(imagen: string, titulo: string): Promise<Blob> {
  const { ancho, alto } = LIENZO_PORTADA;
  const geologica = familia("--font-geologica", "Geologica, system-ui, sans-serif");
  const martian = familia("--font-martian", "'Martian Mono', ui-monospace, monospace");
  await Promise.all([
    document.fonts.load(`500 96px ${geologica}`).catch(() => []),
    document.fonts.load(`400 26px ${martian}`).catch(() => []),
  ]);

  const img = new Image();
  img.decoding = "async";
  img.src = imagen;
  await img.decode();

  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("El navegador no pudo crear el lienzo de la portada.");

  ctx.fillStyle = "#05060A";
  ctx.fillRect(0, 0, ancho, alto);
  const r = recorteCubrir({ ancho: img.naturalWidth || 1024, alto: img.naturalHeight || 1536 }, { ancho, alto });
  ctx.drawImage(img, r.x, r.y, r.w, r.h);

  const medir = (texto: string, tamano: number) => {
    ctx.font = `500 ${tamano}px ${geologica}`;
    ctx.letterSpacing = `${(-0.02 * tamano).toFixed(1)}px`;
    return ctx.measureText(texto).width;
  };
  const d = disponerTitulo(titulo, medir);

  // Velo: la imagen se apaga detrás del título para que se lea siempre (no es decorativo).
  const velo = ctx.createLinearGradient(0, 0, 0, d.velo);
  velo.addColorStop(0, "rgba(5,6,10,0.88)");
  velo.addColorStop(0.55, "rgba(5,6,10,0.55)");
  velo.addColorStop(1, "rgba(5,6,10,0)");
  ctx.fillStyle = velo;
  ctx.fillRect(0, 0, ancho, d.velo);
  // Y un poco abajo, para que el borde del feed no corte en seco.
  const pie = ctx.createLinearGradient(0, alto - 360, 0, alto);
  pie.addColorStop(0, "rgba(5,6,10,0)");
  pie.addColorStop(1, "rgba(5,6,10,0.6)");
  ctx.fillStyle = pie;
  ctx.fillRect(0, alto - 360, ancho, 360);

  // Marca: anillo punteado (IA) + «liveguide».
  const rAnillo = d.marca.tamano * 0.42;
  const cxAnillo = d.marca.x + rAnillo;
  const cyAnillo = d.marca.y - d.marca.tamano * 0.36;
  ctx.save();
  ctx.strokeStyle = "rgba(243,246,248,0.8)";
  ctx.lineWidth = 2;
  ctx.setLineDash([2.5, 4]);
  ctx.beginPath();
  ctx.arc(cxAnillo, cyAnillo, rAnillo, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.font = `400 ${d.marca.tamano}px ${martian}`;
  ctx.letterSpacing = "1px";
  ctx.fillStyle = "rgba(243,246,248,0.78)";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(d.marca.texto, d.marca.x + rAnillo * 2 + 14, d.marca.y);

  // Título.
  ctx.font = `500 ${d.tamano}px ${geologica}`;
  ctx.letterSpacing = `${(-0.02 * d.tamano).toFixed(1)}px`;
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 24;
  for (const l of d.lineas) ctx.fillText(l.texto, l.x, l.y);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo exportar la portada."))), "image/webp", 0.88),
  );
}

async function subirPortada(blob: Blob, codigo: string, reelId: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
  // Con marca de tiempo: «Rehacer» no pisa la anterior ni queda vieja en la CDN.
  const ruta = `portadas/${codigo}/${reelId}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET_CLIPS).upload(ruta, blob, { contentType: blob.type || "image/png", upsert: true });
  if (error) return null;
  return sb.storage.from(BUCKET_CLIPS).getPublicUrl(ruta).data.publicUrl;
}
