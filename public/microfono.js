// El AudioWorklet corre a 16 kHz. Buscamos una pausa antes del límite de 6 s.
class Microfono extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(96000);
    this.n = this.silencio = 0;
    this.port.onmessage = () => {
      this.enviar();
      this.port.postMessage(null);
    };
  }
  enviar() {
    if (this.n) this.port.postMessage(this.buffer.slice(0, this.n));
    this.n = this.silencio = 0;
  }
  process(inputs) {
    const canal = inputs[0]?.[0];
    if (!canal) return true;
    this.buffer.set(canal, this.n);
    this.n += canal.length;
    this.silencio = canal.some(x => Math.abs(x) > 0.012) ? 0 : this.silencio + canal.length;
    if (this.n >= 96000 || (this.n >= 32000 && this.silencio >= 4800)) this.enviar();
    return true;
  }
}
registerProcessor("microfono", Microfono);
