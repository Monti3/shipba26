import { describe, expect, it } from "vitest";
import {
  ESPERA_TIEMPOS_MS,
  esperaReconexion,
  frasesIniciales,
  keytermsDe,
  leerMensajeScribe,
  mensajeAudio,
  previoDe,
  reaccionAError,
  reducirFrases,
  urlScribe,
  type EstadoFrases,
  type EventoFrases,
  type SalidaFrases,
} from "./scribe";

/** Pasa una lista de eventos y junta todas las salidas. */
function correr(eventos: EventoFrases[], e0: EstadoFrases = frasesIniciales("s1")) {
  let estado = e0;
  const salidas: SalidaFrases[] = [];
  for (const ev of eventos) {
    const r = reducirFrases(estado, ev);
    estado = r.estado;
    salidas.push(...r.salidas);
  }
  return { estado, salidas, finales: salidas.flatMap((s) => (s.tipo === "final" ? [s.segmento] : [])) };
}

const msj = (crudo: object, ahoraMs: number): EventoFrases => ({ tipo: "mensaje", m: leerMensajeScribe(JSON.stringify(crudo))!, ahoraMs });
const palabra = (text: string, start: number, end: number) => ({ text, start, end, type: "word" });
const espacio = (start: number) => ({ text: " ", start, end: start, type: "spacing" });

describe("URL y mensajes del cliente", () => {
  it("arma la URL documentada: token, PCM 16 kHz, español, VAD y tiempos por palabra", () => {
    const u = new URL(urlScribe("wss://api.elevenlabs.io/v1/speech-to-text/realtime", { token: "sutkn_1" }));
    expect(u.origin + u.pathname).toBe("wss://api.elevenlabs.io/v1/speech-to-text/realtime");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      model_id: "scribe_v2_realtime",
      token: "sutkn_1",
      audio_format: "pcm_16000",
      language_code: "es",
      commit_strategy: "vad",
      vad_silence_threshold_secs: "0.7",
      include_timestamps: "true",
    });
  });

  it("el pedazo de audio lleva sample_rate y, solo si hay, previous_text", () => {
    expect(JSON.parse(mensajeAudio("AAA="))).toEqual({ message_type: "input_audio_chunk", audio_base_64: "AAA=", commit: false, sample_rate: 16000 });
    expect(JSON.parse(mensajeAudio("AAA=", "charla de cardiología")).previous_text).toBe("charla de cardiología");
  });

  it("el glosario se limpia y respeta los topes de keyterms en vivo", () => {
    expect(keytermsDe([" bypass ", "Bypass", "", "stent   coronario"])).toEqual(["bypass", "stent coronario"]);
    const muchos = Array.from({ length: 150 }, (_, i) => `t${i}`);
    expect(keytermsDe(muchos)).toHaveLength(100);
    const largos = Array.from({ length: 40 }, (_, i) => `${"x".repeat(45)}${i}`);
    expect(keytermsDe(largos).join("").length).toBeLessThanOrEqual(1000);
  });

  it("previous_text: menos de 50 caracteres y sin cortar palabras", () => {
    expect(previoDe("  hola   mundo ")).toBe("hola mundo");
    const p = previoDe("la arteria coronaria izquierda se tapa y hace falta un puente de safena");
    expect(p.length).toBeLessThanOrEqual(50);
    expect("la arteria coronaria izquierda se tapa y hace falta un puente de safena".endsWith(p)).toBe(true);
    expect(p.startsWith(" ")).toBe(false);
  });
});

describe("mensajes del servidor", () => {
  it("lee los tipos documentados", () => {
    expect(leerMensajeScribe('{"message_type":"session_started","session_id":"abc","config":{}}')).toEqual({ tipo: "sesion", id: "abc" });
    expect(leerMensajeScribe({ message_type: "partial_transcript", text: "hola" })).toEqual({ tipo: "parcial", texto: "hola" });
    expect(leerMensajeScribe({ message_type: "committed_transcript", text: "hola." })).toEqual({ tipo: "commit", texto: "hola.", palabras: null });
    expect(
      leerMensajeScribe({
        message_type: "committed_transcript_with_timestamps",
        text: "hola mundo",
        language_code: "es",
        words: [palabra("hola", 0.1, 0.4), espacio(0.4), palabra("mundo", 0.5, 0.9)],
      }),
    ).toEqual({ tipo: "commit", texto: "hola mundo", palabras: [{ texto: "hola", inicioS: 0.1, finS: 0.4 }, { texto: "mundo", inicioS: 0.5, finS: 0.9 }] });
    expect(leerMensajeScribe({ message_type: "auth_error", error: "token inválido" })).toEqual({ tipo: "error", codigo: "auth_error", mensaje: "token inválido" });
    expect(leerMensajeScribe({ message_type: "keyterms_updated", keyterm_count: 3 })).toMatchObject({ tipo: "aviso" });
  });

  it("lo que no entiende no rompe nada", () => {
    expect(leerMensajeScribe("no es json")).toBeNull();
    expect(leerMensajeScribe({ texto: "sin tipo" })).toBeNull();
    expect(leerMensajeScribe({ message_type: "committed_transcript_with_timestamps", text: "x", words: "basura" })).toEqual({ tipo: "commit", texto: "x", palabras: null });
  });

  it("clasifica los errores: los de cuenta pasan al siguiente motor, los de servicio reconectan", () => {
    expect(reaccionAError("auth_error")).toBe("definitivo");
    expect(reaccionAError("quota_exceeded")).toBe("definitivo");
    expect(reaccionAError("unaccepted_terms")).toBe("definitivo");
    expect(reaccionAError("invalid_request")).toBe("sin-extras");
    expect(reaccionAError("commit_throttled")).toBe("ignorar");
    expect(reaccionAError("rate_limited")).toBe("reconectar");
    expect(reaccionAError("transcriber_error")).toBe("reconectar");
    expect(reaccionAError("algo_nuevo")).toBe("reconectar");
  });

  it("espera de reconexión creciente, con tope y azar acotado", () => {
    expect(esperaReconexion(0, 0.5)).toBe(400);
    expect(esperaReconexion(1, 0.5)).toBe(800);
    expect(esperaReconexion(2, 0.5)).toBe(1600);
    expect(esperaReconexion(10, 0.5)).toBe(6000);
    expect(esperaReconexion(0, 0)).toBe(300);
    expect(esperaReconexion(0, 1)).toBe(500);
  });
});

describe("frases: de mensajes a segmentos de la charla", () => {
  it("parciales en vivo y una frase cerrada con palabras en tiempo de charla", () => {
    const { finales, salidas, estado } = correr([
      { tipo: "conectada", desfaseMs: 10_000 },
      msj({ message_type: "partial_transcript", text: "la arteria" }, 11_200),
      msj({ message_type: "partial_transcript", text: "la arteria se tapa" }, 11_900),
      msj({ message_type: "committed_transcript_with_timestamps", text: "La arteria se tapa.", words: [palabra("La", 0.8, 1.0), palabra("arteria", 1.0, 1.5), palabra("se", 1.6, 1.7), palabra("tapa.", 1.7, 2.1)] }, 12_900),
    ]);
    expect(salidas.filter((s) => s.tipo === "parcial").map((s) => (s as { texto: string }).texto)).toEqual(["la arteria", "la arteria se tapa", ""]);
    expect(finales).toEqual([
      {
        id: "el-s1",
        sessionId: "s1",
        startMs: 10_800,
        endMs: 12_100,
        text: "La arteria se tapa.",
        words: [
          { w: "La", startMs: 10_800, endMs: 11_000 },
          { w: "arteria", startMs: 11_000, endMs: 11_500 },
          { w: "se", startMs: 11_600, endMs: 11_700 },
          { w: "tapa.", startMs: 11_700, endMs: 12_100 },
        ],
        final: true,
      },
    ]);
    // Latencias: primer parcial 400 ms después de la primera palabra; frase 800 ms después de la última.
    expect(estado.latencia).toEqual({ parcialMs: 400, finalMs: 800 });
    expect(salidas.at(-1)).toEqual({ tipo: "latencia", latencia: { parcialMs: 400, finalMs: 800 } });
  });

  it("si llegan las dos versiones de la misma frase, sale una sola (con tiempos)", () => {
    const conTiempos = { message_type: "committed_transcript_with_timestamps", text: "Hola.", words: [palabra("Hola.", 0.2, 0.6)] };
    const plano = { message_type: "committed_transcript", text: "Hola." };
    // Primero la plana: espera un momento la de tiempos.
    const a = correr([{ tipo: "conectada", desfaseMs: 0 }, msj(plano, 1000), msj(conTiempos, 1100), { tipo: "tick", ahoraMs: 2000 }]);
    expect(a.finales).toHaveLength(1);
    expect(a.finales[0].words).toHaveLength(1);
    // Primero la de tiempos: la plana se ignora.
    const b = correr([{ tipo: "conectada", desfaseMs: 0 }, msj(conTiempos, 1000), msj(plano, 1050), { tipo: "tick", ahoraMs: 3000 }]);
    expect(b.finales).toHaveLength(1);
  });

  it("si la versión con tiempos no llega, la frase sale igual (sin palabras) al vencer la espera", () => {
    const r = correr([
      { tipo: "conectada", desfaseMs: 0 },
      msj({ message_type: "committed_transcript", text: "Una idea sin tiempos." }, 5000),
      { tipo: "tick", ahoraMs: 5000 + ESPERA_TIEMPOS_MS - 50 },
    ]);
    expect(r.finales).toHaveLength(0);
    const r2 = correr([{ tipo: "tick", ahoraMs: 5000 + ESPERA_TIEMPOS_MS }], r.estado);
    expect(r2.finales).toHaveLength(1);
    expect(r2.finales[0]).toMatchObject({ text: "Una idea sin tiempos.", endMs: 4700, final: true });
    expect(r2.finales[0].words).toBeUndefined();
    expect(r2.finales[0].startMs).toBeLessThan(r2.finales[0].endMs);
  });

  it("al reconectar, los tiempos se cuentan desde el primer audio de la conexión nueva", () => {
    const r = correr([
      { tipo: "conectada", desfaseMs: 0 },
      msj({ message_type: "committed_transcript_with_timestamps", text: "uno", words: [palabra("uno", 1, 1.4)] }, 2000),
      { tipo: "conectada", desfaseMs: 30_000 },
      msj({ message_type: "committed_transcript_with_timestamps", text: "dos", words: [palabra("dos", 0.5, 0.9)] }, 31_500),
    ]);
    expect(r.finales.map((s) => [s.startMs, s.endMs])).toEqual([
      [1000, 1400],
      [30_500, 30_900],
    ]);
    expect(r.finales.map((s) => s.id)).toEqual(["el-s1", "el-s2"]);
  });

  it("tolera tiempos relativos a la frase (no documentado): nunca retroceden", () => {
    const r = correr([
      { tipo: "conectada", desfaseMs: 0 },
      msj({ message_type: "committed_transcript_with_timestamps", text: "primera frase", words: [palabra("primera", 0.2, 0.6), palabra("frase", 0.6, 1.0)] }, 8000),
      msj({ message_type: "committed_transcript_with_timestamps", text: "segunda", words: [palabra("segunda", 0.1, 0.5)] }, 12_000),
    ]);
    // Si fueran desde la conexión, «segunda» caería en 100 ms, antes que la primera frase.
    expect(r.finales[1].startMs).toBeGreaterThanOrEqual(r.finales[0].endMs);
    expect(r.finales[1].endMs).toBeLessThanOrEqual(12_000);
  });

  it("descarta commits vacíos y rellenos, y limpia el parcial", () => {
    const r = correr([
      { tipo: "conectada", desfaseMs: 0 },
      msj({ message_type: "partial_transcript", text: "eh" }, 500),
      msj({ message_type: "committed_transcript_with_timestamps", text: "  ", words: [] }, 900),
      msj({ message_type: "committed_transcript", text: "Gracias." }, 1500),
      { tipo: "tick", ahoraMs: 5000 },
    ]);
    expect(r.finales).toHaveLength(0);
    expect(r.salidas).toContainEqual({ tipo: "parcial", texto: "" });
  });

  it("una conexión nueva no pierde la frase que esperaba sus tiempos", () => {
    const r = correr([
      { tipo: "conectada", desfaseMs: 0 },
      msj({ message_type: "committed_transcript", text: "se cortó justo acá" }, 3000),
      { tipo: "conectada", desfaseMs: 4000 },
    ]);
    expect(r.finales.map((s) => s.text)).toEqual(["se cortó justo acá"]);
  });
});
