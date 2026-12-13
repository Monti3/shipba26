/**
 * Token de sesión firmado (HMAC-SHA256 con LIVEGUIDE_SESSION_SECRET).
 *
 * Viaja en una cookie HttpOnly que pone `src/proxy.ts` al abrir cualquier página, así
 * el navegador la manda sola en cada fetch a /api/* y el código de cliente no cambia.
 * Formato: v1.<rol>.<sid>.<vence en segundos>.<firma base64url>
 *
 * Usa Web Crypto para andar igual en Node y en el runtime del proxy.
 */

export const COOKIE_SESION = "lg_sesion";
export const DURACION_SESION_S = 12 * 60 * 60;
/** Con menos de esto por delante, se renueva sola. */
export const RENOVAR_SI_FALTAN_S = 6 * 60 * 60;

/** «e» = estudio (puede usar la IA) · «p» = público (solo mira). */
export type Rol = "e" | "p";
export type Sesion = { rol: Rol; sid: string; vence: number };

const codificador = new TextEncoder();
const claves = new Map<string, Promise<CryptoKey>>();

function clave(secreto: string) {
  let k = claves.get(secreto);
  if (!k) {
    k = crypto.subtle.importKey("raw", codificador.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
      "verify",
    ]);
    claves.set(secreto, k);
  }
  return k;
}

function aBase64Url(bytes: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> | null {
  try {
    const s = atob(texto.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function nuevoSid(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return aBase64Url(bytes.buffer);
}

export async function firmarSesion(
  secreto: string,
  datos: { rol: Rol; sid?: string },
  ahoraMs = Date.now(),
): Promise<{ token: string; sesion: Sesion }> {
  const sesion: Sesion = {
    rol: datos.rol,
    sid: datos.sid ?? nuevoSid(),
    vence: Math.floor(ahoraMs / 1000) + DURACION_SESION_S,
  };
  const cuerpo = `v1.${sesion.rol}.${sesion.sid}.${sesion.vence}`;
  const firma = await crypto.subtle.sign("HMAC", await clave(secreto), codificador.encode(cuerpo));
  return { token: `${cuerpo}.${aBase64Url(firma)}`, sesion };
}

/** Devuelve la sesión si la firma es válida y no venció; si no, null. */
export async function verificarSesion(
  secreto: string,
  token: string | undefined | null,
  ahoraMs = Date.now(),
): Promise<Sesion | null> {
  if (!token || token.length > 200) return null;
  const partes = token.split(".");
  if (partes.length !== 5 || partes[0] !== "v1") return null;
  const [, rol, sid, venceTexto, firmaTexto] = partes;
  if (rol !== "e" && rol !== "p") return null;
  if (!/^[\w-]{8,32}$/.test(sid) || !/^\d{9,11}$/.test(venceTexto)) return null;
  const firma = deBase64Url(firmaTexto);
  if (!firma) return null;
  const valida = await crypto.subtle.verify(
    "HMAC",
    await clave(secreto),
    firma,
    codificador.encode(`v1.${rol}.${sid}.${venceTexto}`),
  );
  if (!valida) return null;
  const vence = Number(venceTexto);
  if (vence * 1000 <= ahoraMs) return null;
  return { rol, sid, vence };
}

/** Comparación en tiempo constante (para la llave del estudio). */
export function igualSeguro(a: string, b: string): boolean {
  const x = codificador.encode(a);
  const y = codificador.encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}
