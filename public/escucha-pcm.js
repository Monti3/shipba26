// Voz con ElevenLabs en vivo (src/core/adaptadores/voz-elevenlabs.ts). Solo junta el primer
// canal en bloques de ~43 ms y los manda al hilo principal, que re-muestrea a 16 kHz
// (src/core/dominio/pcm.ts) y arma pedazos de 100 ms. Sin cálculo acá: nada que pueda trabar el audio.
const BLOQUE = 2048;
class EscuchaPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(BLOQUE);
    this.n = 0;
  }
  process(inputs) {
    const canal = inputs[0]?.[0];
    if (!canal) return true;
    let i = 0;
    while (i < canal.length) {
      const cuantos = Math.min(canal.length - i, BLOQUE - this.n);
      this.buffer.set(canal.subarray(i, i + cuantos), this.n);
      this.n += cuantos;
      i += cuantos;
      if (this.n === BLOQUE) {
        const salida = this.buffer;
        this.port.postMessage(salida, [salida.buffer]);
        this.buffer = new Float32Array(BLOQUE);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("escucha-pcm", EscuchaPcm);
