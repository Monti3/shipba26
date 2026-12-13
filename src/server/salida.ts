/** Tope de salida de una respuesta en streaming (la slide rica). */
export const MAX_SALIDA_ARTISTA = 200_000;

/**
 * Corta un stream cuando pasa de `maxBytes` y cancela el origen, así el modelo deja de
 * generar (y de cobrar) si se desboca. Lo ya enviado queda; el cliente ve un fin normal.
 */
export function limitarSalida(
  origen: ReadableStream<Uint8Array>,
  maxBytes = MAX_SALIDA_ARTISTA,
): ReadableStream<Uint8Array> {
  const lector = origen.getReader();
  let enviados = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controlador) {
      const { value, done } = await lector.read();
      if (done) {
        controlador.close();
        return;
      }
      const resto = maxBytes - enviados;
      if (value.byteLength >= resto) {
        if (resto > 0) controlador.enqueue(value.subarray(0, resto));
        enviados = maxBytes;
        controlador.close();
        console.warn(JSON.stringify({ lg: "guardia", evento: "salida_cortada", maxBytes }));
        await lector.cancel("tope de salida").catch(() => {});
        return;
      }
      enviados += value.byteLength;
      controlador.enqueue(value);
    },
    cancel(motivo) {
      return lector.cancel(motivo).catch(() => {});
    },
  });
}
