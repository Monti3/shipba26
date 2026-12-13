"use client";

import type { Pantalla } from "../dominio/presentacion";

/**
 * Pantallas del sistema y ventanas sobre ellas, para el modo presentación.
 *
 * - Chrome y Edge (Windows y macOS) traen la Window Management API: con permiso, se listan
 *   las pantallas y la ventana de proyección se abre ya ubicada en la elegida.
 * - Safari y Firefox no la tienen: se abre una ventana aparte y se lleva al proyector a mano
 *   (con el atajo de cada sistema, ver `atajoParaMover`).
 * - Pantalla completa siempre exige un clic o una tecla en la ventana que se agranda: es una
 *   regla de todos los navegadores, no se puede saltear.
 */

/* Tipos mínimos de la Window Management API (todavía no están en lib.dom). */
type ScreenDetailed = Screen & {
  availLeft: number;
  availTop: number;
  left: number;
  top: number;
  isPrimary: boolean;
  isInternal: boolean;
  label: string;
};
type ScreenDetails = EventTarget & { screens: ScreenDetailed[]; currentScreen: ScreenDetailed };
type ConGetScreenDetails = Window & { getScreenDetails?: () => Promise<ScreenDetails> };
type PantallaExtendida = Screen & { isExtended?: boolean };

export type Sistema = "mac" | "windows" | "otro";

export function sistema(): Sistema {
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  const p = (n.userAgentData?.platform || n.platform || n.userAgent || "").toLowerCase();
  if (p.includes("mac")) return "mac";
  if (p.includes("win")) return "windows";
  return "otro";
}

/** El navegador puede listar pantallas y abrir ventanas en otra (Chrome y Edge de escritorio). */
export const puedeElegirPantalla = () => typeof window !== "undefined" && "getScreenDetails" in window;

/**
 * Hay más de una pantalla en modo extendido. Se sabe sin pedir permiso solo en Chromium;
 * en el resto, null (no se sabe).
 */
export function hayOtraPantalla(): boolean | null {
  const s = window.screen as PantallaExtendida;
  return typeof s.isExtended === "boolean" ? s.isExtended : null;
}

export type LecturaPantallas =
  | { tipo: "pantallas"; pantallas: Pantalla[]; alCambiar: (fn: () => void) => () => void }
  | { tipo: "sin-api" }
  | { tipo: "sin-permiso" };

const porId = new Map<string, ScreenDetailed>();

/** Lista las pantallas (la primera vez el navegador pide permiso: llamarla desde un clic o una tecla). */
export async function leerPantallas(): Promise<LecturaPantallas> {
  const w = window as ConGetScreenDetails;
  if (!w.getScreenDetails) return { tipo: "sin-api" };
  let detalles: ScreenDetails;
  try {
    detalles = await w.getScreenDetails();
  } catch {
    return { tipo: "sin-permiso" };
  }
  const pantallas = () => {
    porId.clear();
    return detalles.screens.map((s, i): Pantalla => {
      const id = `${i}:${s.left},${s.top}:${s.width}x${s.height}`;
      porId.set(id, s);
      return {
        id,
        etiqueta: s.label ?? "",
        izquierda: s.left,
        arriba: s.top,
        ancho: s.width,
        alto: s.height,
        principal: s.isPrimary,
        interna: s.isInternal,
        actual: s === detalles.currentScreen,
      };
    });
  };
  const lista = pantallas();
  return {
    tipo: "pantallas",
    pantallas: lista,
    // Se enchufa o se desenchufa el proyector, o se mueve la ventana del estudio.
    alCambiar: (fn) => {
      const avisar = () => {
        pantallas();
        fn();
      };
      detalles.addEventListener("screenschange", avisar);
      detalles.addEventListener("currentscreenchange", avisar);
      return () => {
        detalles.removeEventListener("screenschange", avisar);
        detalles.removeEventListener("currentscreenchange", avisar);
      };
    },
  };
}

/** Relee la lista tras un `alCambiar` (sin volver a pedir permiso). */
export async function releerPantallas(): Promise<Pantalla[]> {
  const r = await leerPantallas();
  return r.tipo === "pantallas" ? r.pantallas : [];
}

const NOMBRE_VENTANA = "lg-presentacion";

/**
 * Abre (o reusa) la ventana de proyección. Llamarla dentro del clic: si no, el bloqueador de
 * ventanas emergentes la frena. Con pantalla, la ventana ocupa toda su área útil; sin
 * pantalla, se abre en 16:9 sobre la actual para arrastrarla.
 */
export function abrirVentana(url: string, pantalla: Pantalla | null): Window | null {
  const s = pantalla ? porId.get(pantalla.id) : null;
  const caja = s
    ? { left: s.availLeft, top: s.availTop, width: s.availWidth, height: s.availHeight }
    : (() => {
        const width = Math.min(1280, Math.round(window.screen.availWidth * 0.7));
        const height = Math.round((width * 9) / 16);
        const base = window as Window & { screenLeft: number; screenTop: number };
        return { left: base.screenLeft + Math.round((window.outerWidth - width) / 2), top: base.screenTop + 60, width, height };
      })();
  const rasgos = `popup=yes,left=${caja.left},top=${caja.top},width=${caja.width},height=${caja.height}`;
  const ventana = window.open(url, NOMBRE_VENTANA, rasgos);
  if (!ventana) return null;
  // Si ya estaba abierta, window.open no la mueve. En Windows con escalas distintas por monitor
  // la ubicación inicial puede caer corrida: se reubica explícitamente.
  try {
    ventana.moveTo(caja.left, caja.top);
    ventana.resizeTo(caja.width, caja.height);
  } catch {}
  ventana.focus();
  return ventana;
}

type ConWebkit = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type DocWebkit = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };

/** Pantalla completa con el respaldo de Safari viejo (webkit). Requiere un gesto del usuario. */
export async function entrarPantallaCompleta(el: HTMLElement = document.documentElement): Promise<boolean> {
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
    else await (el as ConWebkit).webkitRequestFullscreen?.();
    return true;
  } catch {
    return false;
  }
}

export function salirPantallaCompleta() {
  const d = document as DocWebkit;
  if (d.fullscreenElement) d.exitFullscreen().catch(() => {});
  else if (d.webkitFullscreenElement) void d.webkitExitFullscreen?.();
}

export const enPantallaCompleta = () => Boolean(document.fullscreenElement || (document as DocWebkit).webkitFullscreenElement);

/** Suscripción a la entrada y salida de pantalla completa (estándar y webkit). */
export function alCambiarPantallaCompleta(fn: () => void): () => void {
  document.addEventListener("fullscreenchange", fn);
  document.addEventListener("webkitfullscreenchange", fn);
  return () => {
    document.removeEventListener("fullscreenchange", fn);
    document.removeEventListener("webkitfullscreenchange", fn);
  };
}

/** Cómo mandar una ventana a la otra pantalla en cada sistema, para cuando no hay API. */
export function atajoParaMover(s: Sistema): string {
  if (s === "windows") return "Win + Shift + → la manda a la otra pantalla.";
  if (s === "mac") return "Arrastrala a la otra pantalla, o clic derecho en su ícono del Dock › Opciones › Asignar a pantalla.";
  return "Arrastrala a la otra pantalla.";
}

/** Si el proyector está en espejo, hay una sola pantalla: cómo pasarlo a extendido. */
export function atajoParaExtender(s: Sistema): string {
  if (s === "windows") return "Win + P › Extender.";
  if (s === "mac") return "Ajustes del Sistema › Pantallas › usar como pantalla extendida.";
  return "Configurá el proyector como pantalla extendida.";
}

/** Que el proyector no se apague en medio de la charla. */
export function mantenerDespierta(): () => void {
  if (!("wakeLock" in navigator)) return () => {};
  let bloqueo: WakeLockSentinel | null = null;
  const pedir = () => {
    if (document.visibilityState !== "visible") return;
    navigator.wakeLock
      .request("screen")
      .then((b) => (bloqueo = b))
      .catch(() => {});
  };
  pedir();
  document.addEventListener("visibilitychange", pedir);
  return () => {
    document.removeEventListener("visibilitychange", pedir);
    bloqueo?.release().catch(() => {});
  };
}
