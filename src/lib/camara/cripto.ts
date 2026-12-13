import { aBase64Url, BYTES_HUELLA, deBase64Url } from "@/core/dominio/camara";

/**
 * Criptografía del emparejamiento (WebCrypto, igual en el navegador y en los tests):
 * ECDH P-256 para acordar una clave entre la PC y el celular, AES-GCM para sellar la
 * señalización y SHA-256 para la huella de la PC y el nombre del canal.
 */

const sutil = () => globalThis.crypto.subtle;
const texto = new TextEncoder();
const bufer = (b: Uint8Array) => b as unknown as BufferSource;

export function bytesAlAzar(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

async function sha256(datos: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await sutil().digest("SHA-256", bufer(datos)));
}

export type ParDeClaves = { privada: CryptoKey; publica: string };

export async function nuevoParDeClaves(): Promise<ParDeClaves> {
  const par = await sutil().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  return { privada: par.privateKey, publica: aBase64Url(new Uint8Array(await sutil().exportKey("raw", par.publicKey))) };
}

/** Para que el celular sobreviva a una recarga de la pestaña sin perder su lugar. */
export async function exportarPar(par: ParDeClaves): Promise<string> {
  return JSON.stringify({ publica: par.publica, privada: await sutil().exportKey("jwk", par.privada) });
}

export async function importarPar(guardado: string): Promise<ParDeClaves | null> {
  try {
    const dato = JSON.parse(guardado) as { publica: string; privada: JsonWebKey };
    const privada = await sutil().importKey("jwk", dato.privada, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    return typeof dato.publica === "string" ? { privada, publica: dato.publica } : null;
  } catch {
    return null;
  }
}

/** Huella de una clave pública: va dentro del token del QR. */
export async function huellaDe(publica: string): Promise<Uint8Array> {
  const cruda = deBase64Url(publica);
  if (!cruda) throw new Error("Clave pública inválida");
  return (await sha256(cruda)).slice(0, BYTES_HUELLA);
}

/** Canal de señalización: se deriva del token, no se puede adivinar sin haber visto el QR. */
export async function canalDeCamara(token: string): Promise<string> {
  const h = await sha256(texto.encode(`liveguide-camara:${token}`));
  return `cam:${Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Clave de sesión: ECDH entre los dos pares, mezclada con el token (HKDF). Null si la clave ajena no sirve. */
export async function claveCompartida(privada: CryptoKey, publicaAjena: string, token: string): Promise<CryptoKey | null> {
  try {
    const cruda = deBase64Url(publicaAjena);
    if (!cruda) return null;
    const ajena = await sutil().importKey("raw", bufer(cruda), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const secreto = await sutil().deriveBits({ name: "ECDH", public: ajena }, privada, 256);
    const base = await sutil().importKey("raw", secreto, "HKDF", false, ["deriveKey"]);
    return await sutil().deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: bufer(await sha256(texto.encode(token))), info: bufer(texto.encode("liveguide-camara-v1")) },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } catch {
    return null;
  }
}

/** Sella un mensaje. `de` va autenticado: un mensaje de la PC no se puede reenviar como del celular. */
export async function sellar(clave: CryptoKey, de: "pc" | "cel", contenido: unknown): Promise<{ iv: string; c: string }> {
  const iv = bytesAlAzar(12);
  const c = await sutil().encrypt({ name: "AES-GCM", iv: bufer(iv), additionalData: bufer(texto.encode(de)) }, clave, bufer(texto.encode(JSON.stringify(contenido))));
  return { iv: aBase64Url(iv), c: aBase64Url(new Uint8Array(c)) };
}

/** Abre un sobre. Null si no lo selló el otro par (o lo tocaron en el camino). */
export async function abrir(clave: CryptoKey, de: "pc" | "cel", iv: string, c: string): Promise<unknown | null> {
  try {
    const ivCrudo = deBase64Url(iv);
    const cifrado = deBase64Url(c);
    if (!ivCrudo || !cifrado) return null;
    const claro = await sutil().decrypt({ name: "AES-GCM", iv: bufer(ivCrudo), additionalData: bufer(texto.encode(de)) }, clave, bufer(cifrado));
    return JSON.parse(new TextDecoder().decode(claro));
  } catch {
    return null;
  }
}
