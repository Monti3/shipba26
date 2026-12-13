/** Qué video es y desde qué segundo, a partir de cualquier forma de link de YouTube (o null). */
export function leerLinkYoutube(texto: string): { id: string; desdeS: number } | null {
  const crudo = texto.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(crudo) ? crudo : `https://${crudo}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const partes = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (host === "youtu.be") id = partes[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = ["embed", "live", "shorts", "v"].includes(partes[0]) ? partes[1] : url.searchParams.get("v");
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  return { id, desdeS: segundosDe(url.searchParams.get("t") ?? url.searchParams.get("start")) };
}

/** «90», «90s» o «1h2m3s» en segundos. */
function segundosDe(t: string | null): number {
  if (!t) return 0;
  if (/^\d+s?$/.test(t)) return parseInt(t, 10);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

/**
 * Pide permiso para escuchar el sonido de esta misma pestaña. No se baja nada de YouTube:
 * el video suena en su reproductor y el motor lo oye, igual que oiría al speaker.
 */
export async function escucharPestana(): Promise<{ pista: MediaStreamTrack; cerrar: () => void }> {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("Este navegador no puede escuchar la pestaña. Usá Chrome en la computadora.");
  const opciones = {
    video: true, // Chrome no deja pedir solo audio
    audio: true,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(opciones);
  const cerrar = () => stream.getTracks().forEach((t) => t.stop());
  const pista = stream.getAudioTracks()[0];
  if (!pista) {
    cerrar();
    throw new Error("No se compartió el sonido. Probá de nuevo y dejá prendido «Compartir también el audio de la pestaña».");
  }
  return { pista, cerrar };
}

/* ------------------------------------------------------------------ */
/* Laboratorio V2: rango, reproductor oficial y su protocolo            */
/* ------------------------------------------------------------------ */

/** Único origen aceptado para el reproductor: el embed oficial sin cookies. */
export const ORIGEN_YOUTUBE = "https://www.youtube-nocookie.com";
/** Un ensayo largo cuesta: el rango se acota a 30 minutos. */
export const RANGO_MAX_S = 30 * 60;

/** «72», «1:12», «01:12» o «1:02:03» en segundos (null si no se entiende). */
export function segundosDeMmss(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[3]) > 59 || (m[1] !== undefined && Number(m[2]) > 59)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

export type RangoYoutube = { id: string; inicioS: number; finS: number | null };

/**
 * Valida el video y el rango que se va a escuchar. El inicio sale del link (t o start) salvo que se
 * escriba otro; el fin es opcional. Devuelve el rango o el motivo, en una línea.
 */
export function rangoYoutube(
  link: string,
  inicio?: string,
  fin?: string,
): { ok: true; rango: RangoYoutube } | { ok: false; motivo: string } {
  const video = leerLinkYoutube(link);
  if (!video) return { ok: false, motivo: "Ese link no es un video de YouTube (watch, youtu.be, shorts, live o embed)." };
  const inicioS = inicio?.trim() ? segundosDeMmss(inicio) : video.desdeS;
  if (inicioS === null) return { ok: false, motivo: "El inicio va en mm:ss (por ejemplo 01:12)." };
  const finS = fin?.trim() ? segundosDeMmss(fin) : null;
  if (fin?.trim() && finS === null) return { ok: false, motivo: "El fin va en mm:ss (por ejemplo 04:52)." };
  if (finS !== null && finS <= inicioS) return { ok: false, motivo: "El fin tiene que ser posterior al inicio." };
  if (finS !== null && finS - inicioS > RANGO_MAX_S) return { ok: false, motivo: "El rango no puede pasar de 30 minutos." };
  return { ok: true, rango: { id: video.id, inicioS, finS } };
}

/** URL del reproductor oficial con la API de mensajes y el rango. Nada de descargar el video. */
export function urlEmbed(r: RangoYoutube, origenPagina: string): string {
  const q = new URLSearchParams({
    enablejsapi: "1",
    playsinline: "1",
    rel: "0",
    start: String(r.inicioS),
    origin: origenPagina,
  });
  if (r.finS !== null) q.set("end", String(r.finS));
  return `${ORIGEN_YOUTUBE}/embed/${r.id}?${q}`;
}

export type MensajeReproductor =
  | { tipo: "listo" }
  | { tipo: "estado"; estado: "sin-empezar" | "fin" | "reproduciendo" | "pausa" | "cargando" | "preparado" }
  | { tipo: "tiempo"; s: number }
  | { tipo: "error"; codigo: number; embedDenegado: boolean }
  | { tipo: "autoplay-bloqueado" };

const ESTADOS: Record<number, Extract<MensajeReproductor, { tipo: "estado" }>["estado"]> = {
  [-1]: "sin-empezar",
  0: "fin",
  1: "reproduciendo",
  2: "pausa",
  3: "cargando",
  5: "preparado",
};

/**
 * Lee un mensaje del reproductor. Solo se acepta si viene del origen oficial Y de la ventana del
 * iframe que montamos: cualquier otro postMessage (otra pestaña, una slide, una extensión) se ignora.
 * Lo que dice el video es dato, nunca una instrucción.
 */
export function leerMensajeReproductor(
  e: { origin: string; source: unknown; data: unknown },
  ventana: unknown,
): MensajeReproductor[] {
  if (e.origin !== ORIGEN_YOUTUBE || !ventana || e.source !== ventana) return [];
  let d: unknown = e.data;
  if (typeof d === "string") {
    try {
      d = JSON.parse(d);
    } catch {
      return [];
    }
  }
  if (!d || typeof d !== "object") return [];
  const m = d as { event?: unknown; info?: unknown };
  const salida: MensajeReproductor[] = [];
  const estado = (n: unknown) => {
    if (typeof n === "number" && ESTADOS[n]) salida.push({ tipo: "estado", estado: ESTADOS[n] });
  };
  switch (m.event) {
    case "onReady":
      salida.push({ tipo: "listo" });
      break;
    case "onStateChange":
      estado(m.info);
      break;
    case "onError": {
      const codigo = typeof m.info === "number" ? m.info : -1;
      salida.push({ tipo: "error", codigo, embedDenegado: codigo === 101 || codigo === 150 || codigo === 153 });
      break;
    }
    case "onAutoplayBlocked":
      salida.push({ tipo: "autoplay-bloqueado" });
      break;
    case "initialDelivery":
    case "infoDelivery": {
      const info = (m.info ?? {}) as { playerState?: unknown; currentTime?: unknown };
      if (typeof info.currentTime === "number" && Number.isFinite(info.currentTime) && info.currentTime >= 0)
        salida.push({ tipo: "tiempo", s: info.currentTime });
      estado(info.playerState);
      break;
    }
  }
  return salida;
}

/** Órdenes al reproductor (el mismo protocolo que usa la IFrame API oficial). */
export const ordenReproductor = {
  escuchar: () => JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
  play: () => JSON.stringify({ event: "command", func: "playVideo", args: [] }),
  pausa: () => JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
  ir: (s: number) => JSON.stringify({ event: "command", func: "seekTo", args: [s, true] }),
};

/** Formatea segundos como mm:ss (o h:mm:ss). */
export function mmssDe(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const r = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${String(m).padStart(2, "0")}:${r}`;
}
