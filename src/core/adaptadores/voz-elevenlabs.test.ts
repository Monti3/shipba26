import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Segmento } from "../dominio";
import { ConexionScribe, ErrorToken, type SocketScribe, type TokenScribe } from "./voz-elevenlabs";

/** WebSocket de mentira: guarda lo que manda la página y deja «hablar» al servidor. */
class SocketFalso implements SocketScribe {
  readyState = 0;
  enviados: Record<string, unknown>[] = [];
  cerrado = false;
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {}
  send(d: string) {
    this.enviados.push(JSON.parse(d));
  }
  close() {
    this.cerrado = true;
    this.readyState = 3;
  }
  /* lado del servidor */
  abrir() {
    this.readyState = 1;
    this.onopen?.({});
    this.mensaje({ message_type: "session_started", session_id: "ses", config: {} });
  }
  mensaje(m: object) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  cortar(code = 1006, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

const pcm = (n = 1600, v = 1000) => new Int16Array(n).fill(v);

function armar(opciones: { tokens?: (() => Promise<TokenScribe>)[]; glosario?: string[]; tema?: string } = {}) {
  const sockets: SocketFalso[] = [];
  const finales: Segmento[] = [];
  const parciales: string[] = [];
  const fallas: string[] = [];
  const logs: string[] = [];
  let ahora = 0;
  let n = 0;
  const pedirToken = vi.fn(async (): Promise<TokenScribe> => {
    const propio = opciones.tokens?.[n];
    n++;
    if (propio) return propio();
    return { token: `sutkn_${n}`, url: "wss://falso.test/v1/speech-to-text/realtime", modelo: "scribe_v2_realtime" };
  });
  const conexion = new ConexionScribe(
    "s1",
    {
      alParcial: (t) => parciales.push(t),
      alFinal: (s) => finales.push(s),
      alFalla: (m) => fallas.push(m),
      alLog: (t) => logs.push(t),
    },
    {
      pedirToken,
      abrirSocket: (url) => {
        const s = new SocketFalso(url);
        sockets.push(s);
        return s;
      },
      ahora: () => ahora,
      azar: () => 0.5,
    },
    { glosario: opciones.glosario, tema: opciones.tema },
  );
  return {
    conexion,
    sockets,
    finales,
    parciales,
    fallas,
    logs,
    pedirToken,
    avanzar: async (ms: number) => {
      ahora += ms;
      await vi.advanceTimersByTimeAsync(ms);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ElevenLabs en vivo: conexión", () => {
  it("abre con el token de un solo uso, guarda el audio hasta la sesión y lo manda con contexto y glosario", async () => {
    const t = armar({ glosario: ["bypass", "stent"], tema: "Cirugía cardíaca para no médicos" });
    t.conexion.iniciar();
    t.conexion.audio(pcm(), 0);
    t.conexion.audio(pcm(), 100);
    await t.avanzar(0);
    expect(t.sockets).toHaveLength(1);
    const url = new URL(t.sockets[0].url);
    expect(url.searchParams.get("token")).toBe("sutkn_1");
    expect(url.searchParams.get("audio_format")).toBe("pcm_16000");
    // Nada sale antes de session_started.
    expect(t.sockets[0].enviados).toEqual([]);
    t.sockets[0].abrir();
    const [keyterms, primero, segundo] = t.sockets[0].enviados;
    expect(keyterms).toEqual({ message_type: "update_keyterms", keyterms: ["bypass", "stent"] });
    expect(primero).toMatchObject({ message_type: "input_audio_chunk", commit: false, sample_rate: 16000, previous_text: "Cirugía cardíaca para no médicos" });
    expect((primero.audio_base_64 as string).length).toBe(Math.ceil((1600 * 2) / 3) * 4);
    expect(segundo).not.toHaveProperty("previous_text");
    // Después de la sesión, el audio sale directo.
    t.conexion.audio(pcm(), 200);
    expect(t.sockets[0].enviados).toHaveLength(4);
    // Y ya hay un token de reserva para la próxima reconexión.
    expect(t.pedirToken).toHaveBeenCalledTimes(2);
    t.conexion.detener();
  });

  it("entrega parciales y frases cerradas con tiempos de charla", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(1000);
    t.conexion.audio(pcm(), 1000);
    t.sockets[0].abrir();
    await t.avanzar(1500);
    t.sockets[0].mensaje({ message_type: "partial_transcript", text: "hola a" });
    t.sockets[0].mensaje({
      message_type: "committed_transcript_with_timestamps",
      text: "Hola a todos.",
      words: [
        { text: "Hola", start: 0.2, end: 0.5, type: "word" },
        { text: " ", start: 0.5, end: 0.5, type: "spacing" },
        { text: "a", start: 0.5, end: 0.6, type: "word" },
        { text: "todos.", start: 0.6, end: 1.0, type: "word" },
      ],
    });
    expect(t.parciales).toEqual(["hola a", ""]);
    expect(t.finales).toHaveLength(1);
    expect(t.finales[0]).toMatchObject({ text: "Hola a todos.", startMs: 1200, endMs: 2000, final: true });
    expect(t.finales[0].words?.map((w) => w.w)).toEqual(["Hola", "a", "todos."]);
    t.conexion.detener();
  });

  it("si se corta, reconecta con token nuevo, sin perder el audio del corte y con lo último dicho como contexto", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    t.sockets[0].abrir();
    t.sockets[0].mensaje({ message_type: "committed_transcript_with_timestamps", text: "la primera idea", words: [{ text: "idea", start: 0, end: 0.3, type: "word" }] });
    t.sockets[0].cortar(1006);
    // Audio mientras está caído: se guarda.
    t.conexion.audio(pcm(1600, 7), 5000);
    await t.avanzar(300); // la espera es 400 ms
    expect(t.sockets).toHaveLength(1);
    await t.avanzar(200);
    expect(t.sockets).toHaveLength(2);
    expect(new URL(t.sockets[1].url).searchParams.get("token")).toBe("sutkn_2");
    t.sockets[1].abrir();
    const audio = t.sockets[1].enviados.filter((m) => m.message_type === "input_audio_chunk");
    expect(audio).toHaveLength(1);
    expect(audio[0].previous_text).toBe("la primera idea");
    expect(t.fallas).toEqual([]);
    t.conexion.detener();
  });

  it("si no arranca la sesión en 8 s, cierra y reintenta", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    await t.avanzar(8000);
    expect(t.sockets[0].cerrado).toBe(true);
    await t.avanzar(500);
    expect(t.sockets).toHaveLength(2);
    t.conexion.detener();
  });

  it("error de cuenta (auth, cuota, términos): pasa al siguiente motor con el motivo", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    t.sockets[0].abrir();
    t.sockets[0].mensaje({ message_type: "quota_exceeded", error: "sin cuota" });
    expect(t.fallas).toEqual(["ElevenLabs: se terminó la cuota de transcripción de la cuenta."]);
    expect(t.sockets[0].cerrado).toBe(true);
    await t.avanzar(10_000);
    expect(t.sockets).toHaveLength(1);
  });

  it("token rechazado por el servidor (sin clave, sin llave): falla sin reintentar", async () => {
    const t = armar({ tokens: [() => Promise.reject(new ErrorToken("Este estudio pide llave", true))] });
    t.conexion.iniciar();
    await t.avanzar(0);
    expect(t.fallas).toEqual(["Este estudio pide llave"]);
    expect(t.sockets).toHaveLength(0);
  });

  it("después de 5 cortes seguidos sin texto, se da por caído; el texto reinicia la cuenta", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    // Uno con texto: la cuenta vuelve a cero.
    t.sockets[0].abrir();
    t.sockets[0].mensaje({ message_type: "partial_transcript", text: "hola" });
    for (let i = 0; i < 4; i++) {
      t.sockets.at(-1)!.cortar();
      await t.avanzar(7000);
      t.sockets.at(-1)!.abrir();
    }
    expect(t.fallas).toEqual([]);
    t.sockets.at(-1)!.cortar();
    await t.avanzar(7000);
    expect(t.fallas).toHaveLength(1);
    expect(t.fallas[0]).toMatch(/se cortó 5 veces seguidas/);
  });

  it("fin del tiempo de sesión: reconecta enseguida y no cuenta como falla", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    for (let i = 0; i < 8; i++) {
      t.sockets.at(-1)!.abrir();
      t.sockets.at(-1)!.mensaje({ message_type: "session_time_limit_exceeded", error: "límite" });
      await t.avanzar(1);
    }
    expect(t.fallas).toEqual([]);
    expect(t.sockets).toHaveLength(9);
    t.conexion.detener();
  });

  it("si el pedido no le gusta (invalid_request), reintenta una vez sin glosario ni contexto", async () => {
    const t = armar({ glosario: ["bypass"], tema: "tema" });
    t.conexion.iniciar();
    t.conexion.audio(pcm(), 0);
    await t.avanzar(0);
    t.sockets[0].abrir();
    t.sockets[0].mensaje({ message_type: "invalid_request", error: "keyterms" });
    t.conexion.audio(pcm(), 100);
    await t.avanzar(500);
    t.sockets[1].abrir();
    expect(t.sockets[1].enviados.some((m) => m.message_type === "update_keyterms")).toBe(false);
    expect(t.sockets[1].enviados[0]).not.toHaveProperty("previous_text");
    t.sockets[1].mensaje({ message_type: "invalid_request", error: "otra vez" });
    expect(t.fallas).toHaveLength(1);
  });

  it("detener corta todo: sin reconexiones ni avisos tardíos", async () => {
    const t = armar();
    t.conexion.iniciar();
    await t.avanzar(0);
    t.sockets[0].abrir();
    t.conexion.detener();
    expect(t.sockets[0].cerrado).toBe(true);
    await t.avanzar(20_000);
    expect(t.sockets).toHaveLength(1);
    expect(t.fallas).toEqual([]);
  });
});
