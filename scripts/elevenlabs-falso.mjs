// ElevenLabs de mentira para las pruebas E2E (tests/e2e/elevenlabs.spec.ts). Habla el protocolo
// documentado de Speech-to-Text Realtime y los endpoints REST que usa el servidor:
// - POST /v1/single-use-token/realtime_scribe (xi-api-key) → { token }
// - WS   /v1/speech-to-text/realtime?token=…&model_id=…&audio_format=pcm_16000…
//        ← input_audio_chunk { audio_base_64, sample_rate, commit, previous_text? } / update_keyterms
//        → session_started, partial_transcript, committed_transcript(+_with_timestamps), errores
// - POST /v1/speech-to-text (batch) → { text, words }
// Control de la prueba: POST /__modo { modo: "normal" | "cortar" | "auth" }, GET /__estado, POST /__reset.
// Uso: node scripts/elevenlabs-falso.mjs (puerto en FALSO_PUERTO, 3312 por defecto).
import { createServer } from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { WebSocketServer } = require("next/dist/compiled/ws");

const PUERTO = Number(process.env.FALSO_PUERTO ?? 3312);
const CLAVE = process.env.FALSO_CLAVE ?? "clave-falsa-e2e";
const TASA = 16000;

const FRASES = [
  "Hoy les voy a contar cómo funciona un bypass coronario.",
  "La arteria tapada se saltea con un puente de otra vena.",
  "Así la sangre vuelve a llegar al corazón.",
];

let modo = "normal";
let estado;
function reset() {
  estado = { tokens: [], usados: [], conexiones: [], batch: 0, rechazos: [] };
}
reset();

const leerCuerpo = (req) =>
  new Promise((resolve) => {
    const partes = [];
    req.on("data", (d) => partes.push(d));
    req.on("end", () => resolve(Buffer.concat(partes)));
  });

const json = (res, estadoHttp, cuerpo) => {
  res.writeHead(estadoHttp, { "Content-Type": "application/json" });
  res.end(JSON.stringify(cuerpo));
};

/** Palabras con tiempos (segundos desde el inicio de la conexión), como committed_transcript_with_timestamps. */
function palabrasDe(frase, desdeS) {
  const words = [];
  let t = desdeS;
  for (const [i, w] of frase.split(" ").entries()) {
    if (i) words.push({ text: " ", start: t, end: t, type: "spacing", logprob: 0 });
    const dur = 0.12 + w.length * 0.03;
    words.push({ text: w, start: +t.toFixed(3), end: +(t + dur).toFixed(3), type: "word", logprob: -0.05, characters: w.split("") });
    t += dur + 0.06;
  }
  return { words, fin: t };
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === "/__modo" && req.method === "POST") {
    modo = JSON.parse((await leerCuerpo(req)).toString() || "{}").modo ?? "normal";
    return json(res, 200, { modo });
  }
  if (url.pathname === "/__reset" && req.method === "POST") {
    reset();
    modo = "normal";
    return json(res, 200, { ok: true });
  }
  if (url.pathname === "/__estado") return json(res, 200, { modo, ...estado });

  if (req.headers["xi-api-key"] !== CLAVE) {
    estado.rechazos.push(url.pathname);
    return json(res, 401, { detail: { status: "invalid_api_key", message: "clave inválida" } });
  }
  if (url.pathname === "/v1/single-use-token/realtime_scribe" && req.method === "POST") {
    const token = `sutkn_e2e_${estado.tokens.length + 1}_${Math.random().toString(36).slice(2, 8)}`;
    estado.tokens.push(token);
    return json(res, 200, { token });
  }
  if (url.pathname === "/v1/speech-to-text" && req.method === "POST") {
    await leerCuerpo(req);
    estado.batch++;
    const frase = "Por servidor por tramos también llega el texto.";
    const { words } = palabrasDe(frase, 0.2);
    return json(res, 200, { language_code: "spa", language_probability: 0.99, text: frase, words });
  }
  json(res, 404, { detail: "no existe" });
});

const wss = new WebSocketServer({ noServer: true });
servidor.on("upgrade", (req, socket, cabeza) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname !== "/v1/speech-to-text/realtime") return socket.destroy();
  wss.handleUpgrade(req, socket, cabeza, (ws) => atender(ws, url));
});

function atender(ws, url) {
  const q = Object.fromEntries(url.searchParams);
  const token = q.token ?? "";
  const conexion = {
    query: { ...q, token: token ? "(presente)" : "(falta)" },
    origen: null,
    muestras: 0,
    pedazos: 0,
    maxRms: 0,
    previo: null,
    keyterms: null,
    errores: [],
    enviados: [],
    cerrada: null,
  };
  estado.conexiones.push(conexion);
  const enviar = (m) => {
    conexion.enviados.push(m.message_type);
    ws.send(JSON.stringify(m));
  };
  const cerrar = (codigo, motivo) => {
    conexion.cerrada = codigo;
    ws.close(codigo, motivo);
  };

  // Token de un solo uso: emitido por nosotros y nunca usado antes.
  if (modo === "auth" || !estado.tokens.includes(token) || estado.usados.includes(token)) {
    enviar({ message_type: "auth_error", error: modo === "auth" ? "token rechazado (modo auth)" : "token inválido o usado" });
    return cerrar(1008, "auth");
  }
  estado.usados.push(token);
  if (q.audio_format !== "pcm_16000" || !q.model_id) {
    enviar({ message_type: "invalid_request", error: "parámetros inválidos" });
    return cerrar(1008, "invalid_request");
  }
  enviar({
    message_type: "session_started",
    session_id: `ses_${estado.conexiones.length}`,
    config: {
      sample_rate: TASA,
      audio_format: q.audio_format,
      language_code: q.language_code ?? null,
      commit_strategy: q.commit_strategy ?? "manual",
      model_id: q.model_id,
      include_timestamps: q.include_timestamps === "true",
    },
  });

  const numero = estado.conexiones.length;
  let frase = (numero - 1) % FRASES.length;
  let inicioFraseS = 0.4;
  let paso = 0;
  ws.on("message", (crudo) => {
    let m;
    try {
      m = JSON.parse(String(crudo));
    } catch {
      conexion.errores.push("json");
      return;
    }
    if (m.message_type === "update_keyterms") {
      conexion.keyterms = m.keyterms;
      return enviar({ message_type: "keyterms_updated", keyterm_count: m.keyterms.length });
    }
    if (m.message_type !== "input_audio_chunk") return conexion.errores.push(`tipo:${m.message_type}`);
    if (m.sample_rate !== TASA || typeof m.audio_base_64 !== "string" || typeof m.commit !== "boolean") {
      conexion.errores.push("pedazo inválido");
      enviar({ message_type: "input_error", error: "pedazo inválido" });
      return cerrar(1008, "input_error");
    }
    if (m.previous_text !== undefined) {
      if (conexion.pedazos > 0) conexion.errores.push("previous_text fuera del primer pedazo");
      conexion.previo = m.previous_text;
    }
    const bytes = Buffer.from(m.audio_base_64, "base64");
    if (bytes.length % 2) conexion.errores.push("bytes impares");
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 2));
    let s = 0;
    for (const v of pcm) s += (v / 32768) ** 2;
    conexion.maxRms = Math.max(conexion.maxRms, pcm.length ? Math.sqrt(s / pcm.length) : 0);
    conexion.pedazos++;
    conexion.muestras += pcm.length;

    // Guion: por cada frase, dos parciales y el cierre, al ritmo del audio que llega.
    const segundos = conexion.muestras / TASA;
    const texto = FRASES[frase];
    const palabras = texto.split(" ");
    const desde = inicioFraseS + 0.6;
    if (paso === 0 && segundos >= desde) {
      paso = 1;
      enviar({ message_type: "partial_transcript", text: palabras.slice(0, 3).join(" ").toLowerCase() });
    } else if (paso === 1 && segundos >= desde + 0.6) {
      paso = 2;
      enviar({ message_type: "partial_transcript", text: palabras.slice(0, 6).join(" ").toLowerCase() });
    } else if (paso === 2 && segundos >= palabrasDe(texto, inicioFraseS).fin + 0.5) {
      // Como el VAD: la frase se cierra medio segundo después de la última palabra.
      const { words, fin } = palabrasDe(texto, inicioFraseS);
      enviar({ message_type: "committed_transcript", text: texto });
      enviar({ message_type: "committed_transcript_with_timestamps", text: texto, language_code: "es", words });
      paso = 0;
      frase = (frase + 1) % FRASES.length;
      inicioFraseS = Math.max(fin, segundos) + 0.3;
      if (modo === "cortar" && numero === 1) setTimeout(() => cerrar(1011, "corte de prueba"), 50);
    }
  });
  ws.on("close", (codigo) => {
    conexion.cerrada ??= codigo;
  });
}

servidor.listen(PUERTO, "127.0.0.1", () => console.log(`ElevenLabs falso en http://127.0.0.1:${PUERTO}`));
