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
