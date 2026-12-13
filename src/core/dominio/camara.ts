import { z } from "zod";

/**
 * Cámara del celular: el speaker da la charla desde la PC y usa el teléfono como cámara.
 * Acá viven las reglas puras: el token del QR privado, quién puede emparejarse, los mensajes
 * de señalización y la máquina de estados de la conexión. El tiempo llega como `ahora`.
 *
 * Modelo de seguridad (lo ejecuta `src/lib/camara`):
 * - El QR lleva un token con 128 bits al azar, su vencimiento y la huella de la clave pública
 *   de la PC. El canal de señalización se deriva del token: quien no lo vio no sabe dónde hablar.
 * - De un solo uso: el primer celular que saluda queda atado por su clave pública. Otro
 *   celular con el mismo QR recibe «usado»; después del vencimiento, «vencido».
 * - El celular verifica la clave de la PC contra la huella del QR, así nadie que haya visto
 *   el QR puede hacerse pasar por la PC. Después del saludo todo viaja sellado (AES-GCM con
 *   la clave acordada por ECDH): solo hablan los dos pares.
 */

/** Tiempo para escanear el QR. Una vez emparejado, el celular puede reconectar sin límite. */
export const VENCE_EMPAREJAR_MS = 5 * 60_000;
/** 128 bits al azar por token. */
export const BYTES_SECRETO = 16;
export const BYTES_HUELLA = 16;

const LARGO_VENCE = 7;
const LARGO_16_BYTES = 22;
const FORMA_TOKEN = new RegExp(`^[0-9a-z]{${LARGO_VENCE}}[A-Za-z0-9_-]{${LARGO_16_BYTES * 2}}$`);
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function aBase64Url(bytes: Uint8Array): string {
  let salida = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    salida += ALFABETO[a >> 2] + ALFABETO[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) salida += ALFABETO[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) salida += ALFABETO[c & 63];
  }
  return salida;
}

export function deBase64Url(texto: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(texto) || texto.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((texto.length * 3) / 4));
  let acumulado = 0;
  let bits = 0;
  let n = 0;
  for (const letra of texto) {
    acumulado = (acumulado << 6) | ALFABETO.indexOf(letra);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[n++] = (acumulado >> bits) & 255;
    }
  }
  return bytes;
}

/* ------------------------- token del QR privado ------------------------- */

export type TokenCamara = {
  crudo: string;
  /** Hasta cuándo se puede emparejar (reloj de pared, ms). */
  venceMs: number;
  /** Huella (base64url) de la clave pública de la PC: el celular la verifica al emparejar. */
  huella: string;
};

/** Token = vencimiento (segundos, base 36) + 128 bits al azar + huella de la clave de la PC. */
export function armarToken(p: { venceMs: number; secreto: Uint8Array; huella: Uint8Array }): string {
  if (p.secreto.length !== BYTES_SECRETO || p.huella.length !== BYTES_HUELLA) throw new Error("Token de cámara: tamaños inválidos");
  const vence = Math.floor(p.venceMs / 1000).toString(36).padStart(LARGO_VENCE, "0");
  if (vence.length !== LARGO_VENCE) throw new Error("Token de cámara: vencimiento fuera de rango");
  return vence + aBase64Url(p.secreto) + aBase64Url(p.huella);
}

export function leerToken(crudo: string | null | undefined): TokenCamara | null {
  if (!crudo || !FORMA_TOKEN.test(crudo)) return null;
  const venceMs = parseInt(crudo.slice(0, LARGO_VENCE), 36) * 1000;
  if (!Number.isFinite(venceMs)) return null;
  return { crudo, venceMs, huella: crudo.slice(LARGO_VENCE + LARGO_16_BYTES) };
}

export type MotivoRechazo =
  /** El enlace no tiene forma de token. */
  | "formato"
  /** Pasó el tiempo para emparejar. */
  | "vencido"
  /** Ya lo usó otro celular. */
  | "usado"
  /** Hay cuenta en los dos lados y no es la misma. */
  | "otra-cuenta"
  /** El speaker no aceptó este celular. */
  | "rechazado"
  /** El estudio cerró el emparejamiento. */
  | "cerrado"
  /** Nadie contesta del otro lado (solo lo decide el celular). */
  | "sin-estudio"
  /** Quien contestó no es la PC que mostró el QR (solo lo decide el celular). */
  | "impostor";

/** Lo que el celular puede saber sin hablar con nadie. */
export function revisarToken(crudo: string | null | undefined, ahora: number): { ok: true; token: TokenCamara } | { ok: false; motivo: "formato" | "vencido" } {
  const token = leerToken(crudo);
  if (!token) return { ok: false, motivo: "formato" };
  if (ahora >= token.venceMs) return { ok: false, motivo: "vencido" };
  return { ok: true, token };
}

/* ------------------------- emparejamiento (decide la PC) ------------------------- */

export type EstadoEmparejamiento =
  | { fase: "esperando"; venceMs: number }
  /** Un celular tomó el token (queda atado a su clave pública). `aceptado`: ya puede mandar video. */
  | { fase: "tomado"; par: string; aceptado: boolean }
  | { fase: "vencido" }
  | { fase: "cerrado" };

export const emparejamientoInicial = (venceMs: number): EstadoEmparejamiento => ({ fase: "esperando", venceMs });

/** Un celular saluda con su clave pública (`par`). Solo el primero, y a tiempo, se queda con el token. */
export function alSaludar(e: EstadoEmparejamiento, p: { par: string; ahora: number }): { estado: EstadoEmparejamiento; respuesta: "bienvenida" | MotivoRechazo } {
  switch (e.fase) {
    case "esperando":
      if (p.ahora >= e.venceMs) return { estado: { fase: "vencido" }, respuesta: "vencido" };
      return { estado: { fase: "tomado", par: p.par, aceptado: false }, respuesta: "bienvenida" };
    case "tomado":
      // El mismo celular puede volver a saludar (se le cortó la red): el vencimiento ya no corre.
      return { estado: e, respuesta: e.par === p.par ? "bienvenida" : "usado" };
    case "vencido":
      return { estado: e, respuesta: "vencido" };
    case "cerrado":
      return { estado: e, respuesta: "cerrado" };
  }
}

/** Misma cuenta: solo se exige cuando hay sesión de speaker en los dos lados. */
export function mismaCuenta(pc: string | null, celular: string | null): boolean {
  return !pc || !celular || pc === celular;
}

/**
 * El celular ya emparejado se presenta (mensaje sellado). Se revisa la cuenta y, si el
 * estudio lo pide (en vivo), el speaker confirma antes de que entre video.
 */
export function alPresentarse(
  e: EstadoEmparejamiento,
  p: { par: string; cuentaPc: string | null; cuentaCelular: string | null; pideConfirmar: boolean },
): { estado: EstadoEmparejamiento; respuesta: "aceptar" | "confirmar" | MotivoRechazo } {
  if (e.fase !== "tomado") return { estado: e, respuesta: e.fase === "esperando" ? "usado" : e.fase };
  if (e.par !== p.par) return { estado: e, respuesta: "usado" };
  if (!mismaCuenta(p.cuentaPc, p.cuentaCelular)) return { estado: e, respuesta: "otra-cuenta" };
  if (e.aceptado) return { estado: e, respuesta: "aceptar" };
  if (p.pideConfirmar) return { estado: e, respuesta: "confirmar" };
  return { estado: { ...e, aceptado: true }, respuesta: "aceptar" };
}

/** El speaker acepta o rechaza al celular que espera confirmación. */
export function alConfirmar(e: EstadoEmparejamiento, acepta: boolean): EstadoEmparejamiento {
  if (e.fase !== "tomado") return e;
  return acepta ? { ...e, aceptado: true } : { fase: "cerrado" };
}

/** Pasa el tiempo: un token que nadie tomó vence solo. */
export function alPasarElTiempo(e: EstadoEmparejamiento, ahora: number): EstadoEmparejamiento {
  return e.fase === "esperando" && ahora >= e.venceMs ? { fase: "vencido" } : e;
}

/* ------------------------- mensajes de señalización ------------------------- */

const Clave = z.string().min(40).max(200);
const Motivo = z.enum(["formato", "vencido", "usado", "otra-cuenta", "rechazado", "cerrado", "sin-estudio", "impostor"]);
const Sdp = z.string().min(1).max(60_000);

/** Lo que viaja por el canal. Solo el saludo va a la vista; el resto, sellado. */
export const CableCamara = z.discriminatedUnion("t", [
  z.object({ t: z.literal("hola"), clave: Clave }),
  z.object({ t: z.literal("bienvenida"), para: Clave, clave: Clave }),
  z.object({ t: z.literal("rechazo"), para: Clave, motivo: Motivo }),
  z.object({ t: z.literal("s"), de: z.enum(["pc", "cel"]), iv: z.string().min(16).max(24), c: z.string().min(1).max(120_000) }),
]);
export type CableCamara = z.infer<typeof CableCamara>;

/** `sesion` cuenta las conexiones WebRTC que armó el celular; `gen`, las ofertas dentro de una. Lo viejo se descarta. */
const Candidato = z.object({ tipo: z.literal("candidato"), sesion: z.number().int(), candidato: z.record(z.string(), z.unknown()).nullable() });

/** Celular → PC (dentro del sobre sellado). */
export const MensajeCelular = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("listo"), dispositivo: z.string().max(80), cuenta: z.string().max(4000).nullable() }),
  z.object({ tipo: z.literal("oferta"), sesion: z.number().int(), gen: z.number().int(), sdp: Sdp }),
  Candidato,
  z.object({ tipo: z.literal("estado"), frente: z.enum(["user", "environment"]), silenciado: z.boolean(), conMicrofono: z.boolean() }),
  z.object({ tipo: z.literal("chau") }),
]);
export type MensajeCelular = z.infer<typeof MensajeCelular>;

/** PC → celular (dentro del sobre sellado). */
export const MensajePc = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("espera") }),
  z.object({ tipo: z.literal("aceptado"), audio: z.boolean() }),
  z.object({ tipo: z.literal("rechazo"), motivo: Motivo }),
  z.object({ tipo: z.literal("respuesta"), sesion: z.number().int(), gen: z.number().int(), sdp: Sdp }),
  Candidato,
  z.object({ tipo: z.literal("audio"), activo: z.boolean() }),
  z.object({ tipo: z.literal("reiniciar") }),
  z.object({ tipo: z.literal("chau") }),
]);
export type MensajePc = z.infer<typeof MensajePc>;

/** Contenido del sobre: `n` crece siempre, así un mensaje repetido o viejo se descarta. */
export const Sobre = z.object({ n: z.number().int().nonnegative(), m: z.unknown() });

/** Número de orden que sobrevive a una recarga: nunca retrocede, ni con el reloj movido. */
export const siguienteOrden = (ultimo: number, ahora: number) => Math.max(ultimo + 1, Math.floor(ahora));

/* ------------------------- máquina de la conexión ------------------------- */

export type FaseConexion = "emparejando" | "conectando" | "activa" | "reintentando" | "caida" | "cerrada";

export type EstadoConexion = {
  fase: FaseConexion;
  /** Desde cuándo no hay video (conectando o reintentando). */
  sinVideoDesdeMs: number;
  /** ICE avisó «disconnected»: puede volver solo, se le da un momento. */
  inestableDesdeMs: number | null;
  ultimoIntentoMs: number;
  intentos: number;
};

export type EstadoIce = "new" | "checking" | "connected" | "completed" | "disconnected" | "failed" | "closed";

export type EventoConexion =
  | { tipo: "emparejado"; ahora: number }
  | { tipo: "ice"; estado: EstadoIce; ahora: number }
  /** El otro lado pidió reconectar, o volvió la señalización después de un corte. */
  | { tipo: "reintentar"; ahora: number }
  | { tipo: "tic"; ahora: number }
  | { tipo: "cerrar" };

/**
 * Efectos, como datos. `reiniciar-ice` y `rehacer` los ejecuta quien ofrece (el celular);
 * `caida` y `vuelta` le avisan a la PC que cambie de fuente.
 */
export type EfectoConexion = "reiniciar-ice" | "rehacer" | "caida" | "vuelta";

export type TiemposConexion = {
  /** Cuánto se espera a que un «disconnected» vuelva solo. */
  graciaMs: number;
  /** Cada cuánto se reintenta. */
  entreIntentosMs: number;
  /** Reinicios de ICE antes de rehacer la conexión entera. */
  reiniciosIce: number;
  /** Sin video durante este tiempo: se da por caída (la PC vuelve a su cámara). */
  caidaMs: number;
};

export const TIEMPOS_CONEXION: TiemposConexion = { graciaMs: 2500, entreIntentosMs: 4000, reiniciosIce: 2, caidaMs: 9000 };

export const conexionInicial = (ahora: number): EstadoConexion => ({ fase: "emparejando", sinVideoDesdeMs: ahora, inestableDesdeMs: null, ultimoIntentoMs: 0, intentos: 0 });

export function reducirConexion(e: EstadoConexion, ev: EventoConexion, t: TiemposConexion = TIEMPOS_CONEXION): { estado: EstadoConexion; efectos: EfectoConexion[] } {
  const igual = { estado: e, efectos: [] as EfectoConexion[] };
  if (e.fase === "cerrada") return igual;
  if (ev.tipo === "cerrar") return { estado: { ...e, fase: "cerrada" }, efectos: [] };

  const reintentar = (ahora: number, base: EstadoConexion = e): { estado: EstadoConexion; efectos: EfectoConexion[] } => {
    const intentos = base.intentos + 1;
    const estaba = base.fase === "caida" ? "caida" : "reintentando";
    return {
      estado: { ...base, fase: estaba, inestableDesdeMs: null, ultimoIntentoMs: ahora, intentos, sinVideoDesdeMs: base.fase === "activa" ? ahora : base.sinVideoDesdeMs },
      efectos: [intentos <= t.reiniciosIce ? "reiniciar-ice" : "rehacer"],
    };
  };

  switch (ev.tipo) {
    case "emparejado":
      return e.fase === "emparejando" ? { estado: { ...e, fase: "conectando", sinVideoDesdeMs: ev.ahora }, efectos: [] } : igual;

    case "ice": {
      if (e.fase === "emparejando") return igual;
      if (ev.estado === "connected" || ev.estado === "completed") {
        if (e.fase === "activa") return { estado: { ...e, inestableDesdeMs: null }, efectos: [] };
        return { estado: { ...e, fase: "activa", inestableDesdeMs: null, intentos: 0 }, efectos: e.fase === "caida" ? ["vuelta"] : [] };
      }
      if (ev.estado === "disconnected") return e.fase === "activa" && e.inestableDesdeMs === null ? { estado: { ...e, inestableDesdeMs: ev.ahora }, efectos: [] } : igual;
      if (ev.estado === "failed" || ev.estado === "closed") return e.fase === "activa" || e.fase === "conectando" ? reintentar(ev.ahora) : igual;
      return igual;
    }

    case "reintentar":
      return e.fase === "emparejando" ? igual : reintentar(ev.ahora);

    case "tic": {
      if (e.fase === "activa") return e.inestableDesdeMs !== null && ev.ahora - e.inestableDesdeMs >= t.graciaMs ? reintentar(ev.ahora) : igual;
      if (e.fase === "emparejando") return igual;
      // Conectando, reintentando o caída: sin video.
      let base = e;
      const efectos: EfectoConexion[] = [];
      if (e.fase !== "caida" && ev.ahora - e.sinVideoDesdeMs >= t.caidaMs) {
        base = { ...e, fase: "caida" };
        efectos.push("caida");
      }
      if (base.fase !== "conectando" && ev.ahora - base.ultimoIntentoMs >= t.entreIntentosMs) {
        const r = reintentar(ev.ahora, base);
        return { estado: r.estado, efectos: [...efectos, ...r.efectos] };
      }
      return base === e ? igual : { estado: base, efectos };
    }
  }
}

/** 1280×720 y 720×1280 son «720p»: manda el lado corto. */
export function etiquetaResolucion(ancho: number, alto: number): string | null {
  const corto = Math.min(ancho, alto);
  return corto > 0 ? `${Math.round(corto)}p` : null;
}

/** El estado, dicho sin vueltas, para cada lado. */
export function textoConexion(fase: FaseConexion, lado: "pc" | "celular", resolucion: string | null = null): string {
  const medida = resolucion ? ` · ${resolucion}` : "";
  switch (fase) {
    case "emparejando":
      return lado === "pc" ? "Esperando al celular" : "Buscando el estudio";
    case "conectando":
      return "Conectando";
    case "activa":
      return lado === "pc" ? `Cámara del celular activa${medida}` : `Transmitiendo a la PC${medida}`;
    case "reintentando":
      return "Se cortó, reintentando";
    case "caida":
      return lado === "pc" ? "Sin señal del celular: usando la cámara de la PC" : "Sin conexión con la PC, reintentando";
    case "cerrada":
      return "Desconectado";
  }
}

export const TEXTO_RECHAZO: Record<MotivoRechazo, { titulo: string; cuerpo: string }> = {
  formato: { titulo: "Este enlace no sirve", cuerpo: "Escaneá de nuevo el QR que muestra la PC." },
  vencido: { titulo: "Este QR venció", cuerpo: "Dura cinco minutos. Generá otro desde la PC y escanealo." },
  usado: { titulo: "Este QR ya se usó", cuerpo: "Cada QR empareja un solo celular. Generá otro desde la PC." },
  "otra-cuenta": { titulo: "Es otra cuenta", cuerpo: "Entrá en el celular con la misma cuenta que dio inicio a la charla en la PC." },
  rechazado: { titulo: "La PC no aceptó este celular", cuerpo: "Si fuiste vos, generá otro QR y aceptalo desde la PC." },
  cerrado: { titulo: "La PC cerró la conexión", cuerpo: "Para volver, generá otro QR desde la PC." },
  "sin-estudio": { titulo: "No encuentro la PC", cuerpo: "Dejá abierto el QR en la PC, revisá la conexión del celular y reintentá." },
  impostor: { titulo: "No es la PC que mostró el QR", cuerpo: "Por seguridad no se conectó. Generá otro QR desde la PC." },
};
