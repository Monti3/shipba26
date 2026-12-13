/**
 * Prepara cualquier archivo con audio (mp3, mp4, m4a, mov, wav, ogg, webm, flac, aac…)
 * para transcribirlo: el navegador lo decodifica, lo pasa a mono 16 kHz (lo que usan
 * Whisper y ElevenLabs) y lo parte en tramos WAV chicos.
 *
 * Así sirve cualquier formato que el navegador sepa abrir, y un video largo no choca
 * con el límite de ~4,5 MB por pedido de Vercel ni con el de 25 MB de OpenAI.
 */

const TASA = 16000;
/** 16 kHz mono 16 bits = 32 KB/s → 120 s ≈ 3,7 MB por tramo. */
const TRAMO_S = 120;
/** Busca el corte en el silencio más profundo de los últimos segundos del tramo. */
const BUSCAR_CORTE_S = 12;

export type Tramo = { wav: Blob; desdeMs: number; hastaMs: number };
export type AudioPreparado = { duracionMs: number; tramos: Tramo[]; completo: Blob };

export const EXTENSIONES_ACEPTADAS =
  "audio/*,video/*,.mp3,.mp4,.m4a,.m4v,.mov,.wav,.ogg,.oga,.opus,.webm,.flac,.aac,.mpeg,.mpga,.mkv,.3gp,.caf,.aif,.aiff,.wma";

export async function prepararAudio(archivo: File): Promise<AudioPreparado> {
  const datos = await archivo.arrayBuffer();
  // decodeAudioData remuestrea a la tasa del contexto.
  const ctx = new OfflineAudioContext(1, 1, TASA);
  let buffer: AudioBuffer;
  try {
    buffer = await ctx.decodeAudioData(datos);
  } catch {
    throw new Error(
      `el navegador no pudo leer el audio de «${archivo.name}». Probá con mp3, mp4, m4a o wav, o desde Chrome.`,
    );
  }
  const mono = aMono(buffer);
  if (mono.length < TASA * 0.3) throw new Error("el audio está vacío o dura menos de medio segundo");

  const tramos: Tramo[] = [];
  let inicio = 0;
  while (inicio < mono.length) {
    let fin = Math.min(mono.length, inicio + TRAMO_S * TASA);
    if (fin < mono.length) fin = corteEnSilencio(mono, fin - BUSCAR_CORTE_S * TASA, fin);
    tramos.push({
      wav: aWav(mono.subarray(inicio, fin)),
      desdeMs: Math.round((inicio / TASA) * 1000),
      hastaMs: Math.round((fin / TASA) * 1000),
    });
    inicio = fin;
  }
  return { duracionMs: Math.round((mono.length / TASA) * 1000), tramos, completo: aWav(mono) };
}

function aMono(b: AudioBuffer): Float32Array {
  if (b.numberOfChannels === 1) return b.getChannelData(0);
  const salida = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const canal = b.getChannelData(c);
    for (let i = 0; i < b.length; i++) salida[i] += canal[i] / b.numberOfChannels;
  }
  return salida;
}

/** Índice del centro de la ventana de 100 ms con menos energía entre desde y hasta. */
function corteEnSilencio(m: Float32Array, desde: number, hasta: number): number {
  const ventana = TASA / 10;
  let mejor = hasta;
  let menor = Infinity;
  for (let i = Math.max(0, desde); i + ventana <= hasta; i += ventana / 2) {
    let e = 0;
    for (let j = i; j < i + ventana; j++) e += m[j] * m[j];
    if (e < menor) {
      menor = e;
      mejor = i + ventana / 2;
    }
  }
  return Math.round(mejor);
}

export function aWav(m: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + m.length * 2);
  const v = new DataView(buf);
  const texto = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  texto(0, "RIFF");
  v.setUint32(4, 36 + m.length * 2, true);
  texto(8, "WAVE");
  texto(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, TASA, true);
  v.setUint32(28, TASA * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  texto(36, "data");
  v.setUint32(40, m.length * 2, true);
  for (let i = 0; i < m.length; i++) {
    const s = Math.max(-1, Math.min(1, m[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
