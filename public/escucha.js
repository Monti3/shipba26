// Voz en vivo por tramos (src/lib/escucha.ts). Baja el audio a 16 kHz mono y corta en las pausas:
// un tramo sale cuando hay al menos 1,6 s y una pausa de 0,35 s, o a los 5 s sí o sí.
// Los tramos sin voz no se mandan (Whisper inventa texto sobre silencio).
const TASA = 16000;
const UMBRAL = 0.012;
class Escucha extends AudioWorkletProcessor {
  constructor() {
    super();
    this.paso = sampleRate / TASA;
    this.buffer = new Float32Array(TASA * 6);
    this.n = 0;
    this.total = 0;
    this.silencio = 0;
    this.conVoz = 0;
    this.acum = 0;
    this.cuenta = 0;
    this.pos = 0;
    this.port.onmessage = () => {
      this.enviar();
      this.port.postMessage(null);
    };
  }
  enviar() {
    // Hace falta algo de voz de verdad (≥ 0,12 s por encima del umbral) para que valga la pena.
    if (this.n && this.conVoz >= TASA * 0.12) {
      this.port.postMessage({ audio: this.buffer.slice(0, this.n), desde: this.total - this.n });
    }
    this.n = this.silencio = this.conVoz = 0;
  }
  process(inputs) {
    const canal = inputs[0]?.[0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      this.acum += canal[i];
      this.cuenta++;
      this.pos++;
      if (this.pos < this.paso) continue;
      this.pos -= this.paso;
      const v = this.acum / this.cuenta;
      this.acum = this.cuenta = 0;
      this.total++;
      if (this.n < this.buffer.length) this.buffer[this.n++] = v;
      if (Math.abs(v) > UMBRAL) {
        this.conVoz++;
        this.silencio = 0;
      } else this.silencio++;
    }
    // Todavía no habló: se guarda solo un colchón de 0,3 s para no comerse la primera sílaba.
    if (this.conVoz === 0 && this.n > TASA * 0.5) {
      const colchon = Math.floor(TASA * 0.3);
      this.buffer.copyWithin(0, this.n - colchon, this.n);
      this.n = colchon;
    }
    if (this.n >= TASA * 5 || (this.n >= TASA * 1.6 && this.conVoz > 0 && this.silencio >= TASA * 0.35)) this.enviar();
    return true;
  }
}
registerProcessor("escucha", Escucha);
