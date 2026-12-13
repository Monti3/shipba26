/**
 * Audio para los motores de voz: re-muestreo a 16 kHz y PCM de 16 bits. Puro (sin Web Audio),
 * así se prueba con números. El AudioContext del navegador corre a 44,1 o 48 kHz y no siempre
 * deja crearlo a 16 kHz (Firefox no conecta un micrófono a un contexto de otra tasa).
 */

export type Remuestreador = {
  /** Recibe muestras a la tasa de entrada y devuelve las que salen a la tasa de salida. */
  procesar(entrada: Float32Array): Float32Array;
  /** Muestras de salida entregadas hasta ahora. */
  readonly entregadas: number;
};

/**
 * Baja la tasa promediando cada ventana de entrada (filtro de caja: evita el aliasing más
 * grueso sin costo) e interpola la fracción. Con estado entre llamadas: los pedazos se pegan
 * sin saltos, sea cual sea su largo. Si la entrada ya está a la tasa de salida, copia.
 */
export function crearRemuestreador(tasaEntrada: number, tasaSalida = 16000): Remuestreador {
  if (!(tasaEntrada > 0) || !(tasaSalida > 0)) throw new Error("tasas inválidas");
  const paso = tasaEntrada / tasaSalida;
  /** Índice (en muestras de entrada, desde el inicio) de la próxima muestra de entrada. */
  let pos = 0;
  /** Bajar: la salida k promedia la entrada en [k·paso, (k+1)·paso); `limite` = (k+1)·paso. */
  let limite = paso;
  let suma = 0;
  let cuenta = 0;
  /** Subir: la salida k está en k·paso; se interpola entre la muestra previa y la actual. */
  let siguiente = 0;
  let previa = 0;
  let entregadas = 0;
  return {
    get entregadas() {
      return entregadas;
    },
    procesar(entrada) {
      const salida: number[] = [];
      for (let i = 0; i < entrada.length; i++, pos++) {
        const x = entrada[i];
        if (paso >= 1) {
          suma += x;
          cuenta++;
          if (pos + 1 >= limite - 1e-9) {
            salida.push(suma / cuenta);
            suma = 0;
            cuenta = 0;
            limite += paso;
          }
        } else {
          while (siguiente <= pos + 1e-9) {
            const f = pos === 0 ? 1 : 1 - (pos - siguiente);
            salida.push(previa + (x - previa) * f);
            siguiente += paso;
          }
          previa = x;
        }
      }
      entregadas += salida.length;
      return Float32Array.from(salida);
    },
  };
}

/** Float [-1, 1] → PCM 16 bits con signo (recorta lo que se pasa). */
export function aPcm16(muestras: Float32Array): Int16Array {
  const salida = new Int16Array(muestras.length);
  for (let i = 0; i < muestras.length; i++) {
    const v = Math.max(-1, Math.min(1, muestras[i]));
    salida[i] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
  }
  return salida;
}

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** PCM 16 bits little-endian → base64 (lo que pide `audio_base_64`). Sin `btoa` ni `Buffer`. */
export function pcm16ABase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) {
    const v = pcm[i] & 0xffff;
    bytes[2 * i] = v & 0xff;
    bytes[2 * i + 1] = v >> 8;
  }
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    s += ALFABETO[(n >> 18) & 63] + ALFABETO[(n >> 12) & 63];
    s += i + 1 < bytes.length ? ALFABETO[(n >> 6) & 63] : "=";
    s += i + 2 < bytes.length ? ALFABETO[n & 63] : "=";
  }
  return s;
}

/** Nivel RMS (0–1) de un pedazo: para saber si hubo voz. */
export function nivelRms(muestras: Float32Array | Int16Array): number {
  if (!muestras.length) return 0;
  const escala = muestras instanceof Int16Array ? 1 / 0x8000 : 1;
  let s = 0;
  for (let i = 0; i < muestras.length; i++) {
    const v = muestras[i] * escala;
    s += v * v;
  }
  return Math.sqrt(s / muestras.length);
}
