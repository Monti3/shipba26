import { createHmac } from "node:crypto";

/**
 * Servidores ICE para la cámara del celular (WebRTC).
 * - STUN: público por defecto (`NEXT_PUBLIC_STUN_URL` lo cambia).
 * - TURN (opcional, para redes con NAT simétrico o que bloquean UDP): `NEXT_PUBLIC_TURN_URL`
 *   con una o más URL separadas por coma, y una de dos formas de credencial:
 *     · `TURN_SECRET`: secreto compartido de coturn (`use-auth-secret`). Se entregan
 *       credenciales efímeras de una hora, que es lo recomendado.
 *     · `TURN_USERNAME` + `TURN_CREDENTIAL`: usuario y clave fijos.
 * Las credenciales solo salen por esta ruta; nunca van en el bundle del navegador.
 */

export type ServidorIce = { urls: string | string[]; username?: string; credential?: string };

const STUN = "stun:stun.l.google.com:19302";
const VIDA_S = 3600;

const lista = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

export function servidoresIce(env: Record<string, string | undefined>, ahoraMs: number): ServidorIce[] {
  const stun = lista(env.NEXT_PUBLIC_STUN_URL).filter((u) => /^stuns?:/.test(u));
  const servidores: ServidorIce[] = [{ urls: stun.length ? stun : STUN }];

  const turn = lista(env.NEXT_PUBLIC_TURN_URL).filter((u) => /^turns?:/.test(u));
  if (!turn.length) return servidores;

  const secreto = env.TURN_SECRET?.trim();
  if (secreto) {
    const username = `${Math.floor(ahoraMs / 1000) + VIDA_S}:liveguide`;
    servidores.push({ urls: turn, username, credential: createHmac("sha1", secreto).update(username).digest("base64") });
  } else if (env.TURN_USERNAME?.trim() && env.TURN_CREDENTIAL?.trim()) {
    servidores.push({ urls: turn, username: env.TURN_USERNAME.trim(), credential: env.TURN_CREDENTIAL.trim() });
  }
  // TURN sin credenciales no sirve: se sigue solo con STUN.
  return servidores;
}
