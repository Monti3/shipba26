import type { EnvServidor } from "@/env/servidor";
import { verificarSesion, type Rol, type Sesion } from "./sesion";
import { LimitadorTasa } from "./tasa";

/**
 * Guardia de /api/*: decide si un pedido puede llegar a una ruta que cuesta plata.
 * La aplica `src/proxy.ts` antes de cada ruta, así ninguna ruta nueva queda afuera
 * por olvido. Es una función pura sobre el pedido (testeada en tests/unit/guardia.test.ts).
 *
 * Orden: corte de emergencia → origen propio → tamaño del cuerpo → token de sesión →
 * límites de tasa (sesión, IP y global de la instancia).
 */

const KB = 1024;
const MIN = 60_000;
const HORA = 60 * MIN;

type Limite = { nombre: string; porSesion: number; ventanaMs: number };

export type Politica = {
  /** Rol mínimo: «e» = solo el estudio; null = cualquier sesión válida. */
  rol: Rol | null;
  /** Llama a un modelo pago: la apaga LIVEGUIDE_IA_APAGADA. */
  ia: boolean;
  maxCuerpo: number;
  limites: (env: EnvServidor) => Limite[];
};

/** Por IP se permite el doble que por sesión; en total por instancia, cuatro veces. */
const FACTOR_IP = 2;
const FACTOR_GLOBAL = 4;

export const POLITICAS: Record<string, Politica> = {
  // El director lee cada 5–8 s: unas 12 por minuto en una charla normal.
  "/api/decidir": {
    rol: "e",
    ia: true,
    maxCuerpo: 256 * KB,
    limites: (env) => [{ nombre: "minuto", porSesion: env.LIVEGUIDE_RL_DECIDIR_MIN ?? 30, ventanaMs: MIN }],
  },
  // Investigación grounded asíncrona: una por slide nueva factual, con búsqueda web real.
  "/api/investigar": {
    rol: "e",
    ia: true,
    maxCuerpo: 128 * KB,
    limites: () => [
      { nombre: "minuto", porSesion: 15, ventanaMs: MIN },
      { nombre: "hora", porSesion: 180, ventanaMs: HORA },
    ],
  },
  // La slide rica es lo más caro: una por idea, más un reintento.
  "/api/artista": {
    rol: "e",
    ia: true,
    maxCuerpo: 512 * KB,
    limites: (env) => [
      { nombre: "minuto", porSesion: env.LIVEGUIDE_RL_ARTISTA_MIN ?? 12, ventanaMs: MIN },
      { nombre: "hora", porSesion: env.LIVEGUIDE_RL_ARTISTA_HORA ?? 200, ventanaMs: HORA },
    ],
  },
  "/api/transcribir": {
    rol: "e",
    ia: true,
    maxCuerpo: 26 * KB * KB,
    limites: () => [
      { nombre: "minuto", porSesion: 4, ventanaMs: MIN },
      { nombre: "hora", porSesion: 30, ventanaMs: HORA },
    ],
  },
  // Voz en vivo por tramos (celulares y respaldo): un tramo de pocos segundos cada 2–5 s.
  "/api/transcribir/vivo": {
    rol: "e",
    ia: true,
    maxCuerpo: 700 * KB,
    limites: () => [
      { nombre: "minuto", porSesion: 45, ventanaMs: MIN },
      { nombre: "hora", porSesion: 1500, ventanaMs: HORA },
    ],
  },
  // Portada de un reel: una imagen por idea (más «Rehacer»). Cuerpo chico: solo texto.
  "/api/portada": {
    rol: "e",
    ia: true,
    maxCuerpo: 8 * KB,
    limites: (env) => [
      { nombre: "minuto", porSesion: env.LIVEGUIDE_RL_PORTADA_MIN ?? 6, ventanaMs: MIN },
      { nombre: "hora", porSesion: env.LIVEGUIDE_RL_PORTADA_HORA ?? 60, ventanaMs: HORA },
    ],
  },
  // Token de un solo uso para ElevenLabs en vivo: uno por conexión (más el de reserva). Una
  // charla normal pide 2 al empezar y 1 por cada reconexión; más que esto es un loop o un abuso.
  "/api/transcribir/token": {
    rol: "e",
    ia: true,
    maxCuerpo: 4 * KB,
    limites: () => [
      { nombre: "minuto", porSesion: 10, ventanaMs: MIN },
      { nombre: "hora", porSesion: 120, ventanaMs: HORA },
    ],
  },
  "/api/registro": {
    rol: null,
    ia: false,
    maxCuerpo: 32 * KB,
    limites: () => [{ nombre: "minuto", porSesion: 20, ventanaMs: MIN }],
  },
};

/** Rutas de API nuevas que todavía no tienen política propia: protegidas igual. */
export const POLITICA_POR_DEFECTO: Politica = {
  rol: null,
  ia: false,
  maxCuerpo: 1024 * KB,
  limites: () => [{ nombre: "minuto", porSesion: 60, ventanaMs: MIN }],
};

export type Pedido = {
  metodo: string;
  ruta: string;
  headers: Headers;
  /** Valor de la cookie de sesión, si vino. */
  token: string | undefined;
  /**
   * Mide el cuerpo cuando el pedido no declara Content-Length (envío por tramos).
   * Sin esto, un pedido sin Content-Length se rechaza.
   */
  medirCuerpo?: () => Promise<number>;
};

export type Veredicto =
  | { ok: true; sesion: Sesion | null }
  | { ok: false; estado: number; codigo: string; mensaje: string; reintentarEnS?: number };

const rechazo = (estado: number, codigo: string, mensaje: string, reintentarEnS?: number): Veredicto => ({
  ok: false,
  estado,
  codigo,
  mensaje,
  reintentarEnS,
});

export function ipDe(headers: Headers): string {
  return (
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "desconocida"
  );
}

/**
 * ¿El pedido sale de nuestra propia app? Mira Sec-Fetch-Site (lo pone el navegador y una
 * página ajena no lo puede falsear) y compara el host de Origin/Referer con el del pedido.
 */
export function esOrigenPropio(headers: Headers, origenesExtra: string[] = []): boolean {
  const sitio = headers.get("sec-fetch-site");
  if (sitio && sitio !== "same-origin") return false;
  const declarado = headers.get("origin") ?? headers.get("referer");
  if (!declarado) return false;
  let origen: URL;
  try {
    origen = new URL(declarado);
  } catch {
    return false; // «null» (iframe aislado) o basura
  }
  if (origenesExtra.includes(origen.origin)) return true;
  const hosts = [headers.get("host"), headers.get("x-forwarded-host")?.split(",")[0].trim()].filter(Boolean);
  return hosts.includes(origen.host);
}

const origenesDe = (env: EnvServidor) =>
  (env.LIVEGUIDE_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

export async function evaluarPedido(
  p: Pedido,
  deps: { env: EnvServidor; tasa: LimitadorTasa; ahora?: number },
): Promise<Veredicto> {
  const { env, tasa } = deps;
  const ahora = deps.ahora ?? Date.now();
  const metodo = p.metodo.toUpperCase();
  const ip = ipDe(p.headers);
  const politica = POLITICAS[p.ruta] ?? POLITICA_POR_DEFECTO;

  if (metodo === "OPTIONS") return { ok: true, sesion: null };
  if (metodo === "GET" || metodo === "HEAD") {
    const r = tasa.tocar(`lectura|${ip}`, 120, MIN, ahora);
    return r.ok
      ? { ok: true, sesion: null }
      : rechazo(429, "tasa", "Demasiados pedidos. Probá de nuevo en un momento.", r.reintentarEnS);
  }

  if (politica.ia && env.LIVEGUIDE_IA_APAGADA) {
    return rechazo(503, "ia_apagada", "La IA está apagada por el equipo. Usá el modo Simulado.");
  }

  if (!esOrigenPropio(p.headers, origenesDe(env))) {
    return rechazo(403, "origen", "Este servicio solo se puede usar desde LiveGuide.");
  }

  const declarado = p.headers.get("content-length");
  let largo: number;
  if (declarado !== null && /^\d+$/.test(declarado)) largo = Number(declarado);
  else if (declarado === null && p.medirCuerpo) largo = await p.medirCuerpo();
  else return rechazo(411, "sin_largo", "El pedido tiene que declarar su tamaño (Content-Length).");
  if (largo > politica.maxCuerpo) {
    return rechazo(413, "cuerpo_grande", `El pedido pasa del máximo (${Math.round(politica.maxCuerpo / KB)} KB).`);
  }

  // Sin secreto (desarrollo, o producción sin cargarlo): modo sin token; siguen origen, tamaño y tasa.
  let sesion: Sesion | null = null;
  if (env.LIVEGUIDE_SESSION_SECRET) {
    sesion = await verificarSesion(env.LIVEGUIDE_SESSION_SECRET, p.token, ahora);
    if (!sesion) {
      return rechazo(401, "sesion", "La sesión venció o falta. Recargá la página y probá de nuevo.");
    }
    if (politica.rol === "e" && sesion.rol !== "e") {
      return rechazo(403, "llave", "Este estudio pide llave: entrá con el link del estudio (/vivo?llave=…).");
    }
  }

  const quien = sesion?.sid ?? `ip:${ip}`;
  for (const l of politica.limites(env)) {
    const base = `${p.ruta}|${l.nombre}`;
    const cuentas = [
      tasa.tocar(`${base}|s|${quien}`, l.porSesion, l.ventanaMs, ahora),
      tasa.tocar(`${base}|ip|${ip}`, l.porSesion * FACTOR_IP, l.ventanaMs, ahora),
      tasa.tocar(`${base}|g`, l.porSesion * FACTOR_GLOBAL, l.ventanaMs, ahora),
    ];
    const pasada = cuentas.find((c) => !c.ok);
    if (pasada) {
      return rechazo(
        429,
        "tasa",
        `Demasiados pedidos por ${l.nombre}. Probá de nuevo en ${pasada.reintentarEnS} s.`,
        pasada.reintentarEnS,
      );
    }
  }
  return { ok: true, sesion };
}
