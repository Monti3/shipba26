import { aWav } from "./audio";

/**
 * Escucha por tramos y los manda a procesar. Sin `pista`, abre el micrófono (estudio).
 * Con `pista` (ensayo V2: audio de una pestaña ya compartida) usa ESA pista y nunca pide el micrófono.
 */
export async function escuchar(
  signal: AbortSignal,
  procesar: (audio: Blob, desdeMs: number) => Promise<void>,
  terminar: (error?: Error) => void,
  opciones: { pista?: MediaStreamTrack } = {},
) {
  if (!opciones.pista && !navigator.mediaDevices?.getUserMedia) throw new Error("El micrófono requiere HTTPS o localhost.");
  const ctx = new AudioContext({ sampleRate: 16000 });
  let stream: MediaStream | undefined;
  const cerrar = () => {
    stream?.getTracks().forEach(t => t.stop());
    if (ctx.state !== "closed") void ctx.close();
  };
  signal.addEventListener("abort", cerrar, { once: true });
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule("/microfono.js");
    stream = opciones.pista ? new MediaStream([opciones.pista]) : await navigator.mediaDevices.getUserMedia({ audio: true });
    signal.throwIfAborted();
    const nodo = new AudioWorkletNode(ctx, "microfono");
    let muestras = 0;
    let pendientes = 0;
    let cola = Promise.resolve();
    let fin = false;
    const detener = () => {
      stream?.getTracks().forEach(t => t.stop());
      nodo.port.postMessage("fin");
    };
    const finalizar = (error?: Error) => {
      if (fin || signal.aborted) return;
      fin = true;
      cerrar();
      terminar(error);
    };
    nodo.port.onmessage = ({ data }: MessageEvent<Float32Array | null>) => {
      if (fin || signal.aborted) return;
      if (!data) {
        nodo.port.onmessage = null;
        cerrar();
        void cola.then(() => finalizar());
        return;
      }
      const desde = Math.round(muestras / 16);
      muestras += data.length;
      if (!data.some(x => Math.abs(x) > 0.012)) return;
      if (++pendientes > 8) {
        finalizar(new Error("Whisper no alcanza el ritmo del audio. Probá un modelo más chico o la API."));
        return;
      }
      cola = cola.then(async () => {
        if (!fin && !signal.aborted) await procesar(aWav(data), desde);
        pendientes--;
      }).catch(finalizar);
    };
    nodo.onprocessorerror = () => finalizar(new Error("Falló la captura de audio."));
    stream.getAudioTracks()[0].onended = detener;
    ctx.createMediaStreamSource(stream).connect(nodo).connect(ctx.destination);
    return detener;
  } catch (error) {
    cerrar();
    throw error;
  }
}
