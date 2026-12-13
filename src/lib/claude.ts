import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude (Messages API, SDK oficial). Solo corre en el servidor.
 *
 * - Director: modelo rápido + salida estructurada (JSON con esquema), sin razonar.
 * - Artista: Claude Opus 5.5 en streaming, con el prompt (kit incluido) en caché.
 *
 * Variables: ANTHROPIC_API_KEY (o CLAUDE_API_KEY), ANTHROPIC_MODEL_ARTISTA,
 * ANTHROPIC_MODEL_DIRECTOR, ANTHROPIC_EFFORT_ARTISTA, ANTHROPIC_EFFORT_DIRECTOR,
 * ANTHROPIC_SPEED_ARTISTA (fast | standard), ANTHROPIC_FALLBACKS (0 lo apaga).
 */

const clave = () => process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY || "";
export const hayClaude = () => Boolean(clave());

export const MODELO_ARTISTA_CLAUDE = process.env.ANTHROPIC_MODEL_ARTISTA || "claude-opus-5-5";
export const MODELO_DIRECTOR_CLAUDE = process.env.ANTHROPIC_MODEL_DIRECTOR || "claude-haiku-5-5";

type Esfuerzo = "low" | "medium" | "high" | "xhigh" | "max";
const esfuerzo = (valor: string | undefined, porDefecto: Esfuerzo): Esfuerzo =>
  (["low", "medium", "high", "xhigh", "max"] as const).find((e) => e === valor) ?? porDefecto;

const EFFORT_ARTISTA = esfuerzo(process.env.ANTHROPIC_EFFORT_ARTISTA, "low");
const EFFORT_DIRECTOR = esfuerzo(process.env.ANTHROPIC_EFFORT_DIRECTOR, "low");
/** Modo rápido de Opus 5.5: misma calidad, hasta ~2,5× más tokens por segundo (cuesta el doble). */
const VELOCIDAD_ARTISTA = process.env.ANTHROPIC_SPEED_ARTISTA === "standard" ? "standard" : "fast";
/** Si Opus rechaza un pedido por política, la API lo reintenta sola en otro modelo. */
const CON_FALLBACKS = !["0", "off", "false"].includes(process.env.ANTHROPIC_FALLBACKS ?? "");

let cliente: Anthropic | null = null;
function claude(): Anthropic {
  // maxRetries bajo: en vivo, una respuesta tardía no sirve.
  cliente ??= new Anthropic({ apiKey: clave(), maxRetries: 1 });
  return cliente;
}

export type UsoClaude = {
  /** Tokens del prompt leídos de la caché (si es 0 en pedidos seguidos, la caché no está pegando). */
  cacheLeidos: number;
  cacheEscritos: number;
  entrada: number;
  salida: number;
};

function uso(u: {
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
}): UsoClaude {
  return {
    cacheLeidos: u.cache_read_input_tokens ?? 0,
    cacheEscritos: u.cache_creation_input_tokens ?? 0,
    entrada: u.input_tokens ?? 0,
    salida: u.output_tokens ?? 0,
  };
}

/** El prompt fijo va primero y con marca de caché; lo que cambia en cada pedido va en el mensaje. */
const sistemaEnCache = (texto: string): Anthropic.TextBlockParam[] => [
  { type: "text", text: texto, cache_control: { type: "ephemeral" } },
];

/* ------------------------------------------------------------------ */
/* Director: JSON con esquema                                          */
/* ------------------------------------------------------------------ */

/** Si la API rechazó el esquema una vez, no se vuelve a pagar ese intento en este proceso. */
let sinFormato = false;

function parametrosDirector(
  sistema: string,
  usuario: string,
  esquema: Record<string, unknown>,
  conFormato: boolean,
): Anthropic.MessageCreateParamsNonStreaming {
  const modelo = MODELO_DIRECTOR_CLAUDE;
  const esHaiku = modelo.includes("haiku");
  const viejo = modelo.includes("haiku-4"); // Haiku 4.5 no acepta `effort`
  return {
    model: modelo,
    max_tokens: 2048,
    // Haiku 5.5 deja apagar el razonamiento (con effort ≤ high): es lo más rápido para clasificar.
    // Opus 5.5 y Sonnet 5.5 no lo permiten: ahí se baja con effort.
    ...(esHaiku && !viejo ? { thinking: { type: "disabled" as const } } : {}),
    output_config: {
      ...(viejo ? {} : { effort: EFFORT_DIRECTOR }),
      ...(conFormato ? { format: { type: "json_schema" as const, schema: esquema } } : {}),
    },
    system: sistemaEnCache(sistema),
    messages: [
      {
        role: "user",
        content: conFormato
          ? usuario
          : `${usuario}\n\nRespondé SOLO con un objeto JSON válido (sin \`\`\` ni texto alrededor) que cumpla este esquema:\n${JSON.stringify(esquema)}`,
      },
    ],
  };
}

/** Toma el JSON aunque venga envuelto en texto o en ```json. */
export function extraerJson(texto: string): unknown {
  const t = texto.trim();
  try {
    return JSON.parse(t);
  } catch {
    const i = t.indexOf("{");
    const j = t.lastIndexOf("}");
    if (i < 0 || j <= i) throw new Error("Claude no devolvió JSON");
    return JSON.parse(t.slice(i, j + 1));
  }
}

export async function claudeJson(
  sistema: string,
  usuario: string,
  esquema: Record<string, unknown>,
  timeoutMs = 12000,
): Promise<{ crudo: unknown; modelo: string; uso: UsoClaude }> {
  const pedir = (conFormato: boolean) =>
    claude().messages.create(parametrosDirector(sistema, usuario, esquema, conFormato), {
      timeout: timeoutMs,
    });

  let respuesta: Anthropic.Message;
  try {
    respuesta = await pedir(!sinFormato);
  } catch (e) {
    // Esquema no aceptado por la salida estructurada: se pide JSON por prompt y se valida igual con Zod.
    if (!(e instanceof Anthropic.BadRequestError) || sinFormato) throw e;
    console.warn(`[claude] director: 400 con esquema (${e.message}); sigo con JSON por prompt`);
    sinFormato = true;
    respuesta = await pedir(false);
  }

  if (respuesta.stop_reason === "refusal") throw new Error("Claude rechazó la lectura");
  if (respuesta.stop_reason === "max_tokens") throw new Error("La lectura quedó cortada (max_tokens)");
  const texto = respuesta.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (!texto.trim()) throw new Error("Claude devolvió una lectura vacía");
  return { crudo: extraerJson(texto), modelo: respuesta.model, uso: uso(respuesta.usage) };
}

/* ------------------------------------------------------------------ */
/* Artista: streaming                                                  */
/* ------------------------------------------------------------------ */

type Extras = { rapido: boolean; fallbacks: boolean };

/** Degradaciones recordadas en el proceso para no repetir un intento que ya falló. */
let rapidoBloqueadoHasta = 0;
let sinExtras = false;

function parametrosArtista(sistema: string, usuario: string, reintento: boolean, extras: Extras) {
  return {
    model: MODELO_ARTISTA_CLAUDE,
    // El razonamiento cuenta contra max_tokens: margen de sobra para ~90 líneas de código.
    max_tokens: 32000,
    thinking: { type: "adaptive" as const },
    // Esfuerzo bajo = casi sin pensar antes del primer token. El reintento corrige un error: piensa un poco más.
    output_config: { effort: reintento && EFFORT_ARTISTA === "low" ? ("medium" as const) : EFFORT_ARTISTA },
    ...(extras.rapido ? { speed: "fast" as const } : {}),
    system: sistemaEnCache(sistema),
    messages: [{ role: "user" as const, content: usuario }],
  };
}

function extrasActuales(): Extras {
  return {
    rapido: !sinExtras && VELOCIDAD_ARTISTA === "fast" && Date.now() > rapidoBloqueadoHasta,
    fallbacks: !sinExtras && CON_FALLBACKS,
  };
}

async function abrirStream(sistema: string, usuario: string, reintento: boolean, signal?: AbortSignal) {
  const abrir = (extras: Extras) =>
    claude().beta.messages.create(
      {
        ...parametrosArtista(sistema, usuario, reintento, extras),
        ...(extras.fallbacks
          ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
          : {}),
        stream: true,
      },
      // Con extras no se reintenta dentro del SDK: si fallan, se degrada enseguida (abajo).
      { signal, timeout: 110000, ...(extras.rapido || extras.fallbacks ? { maxRetries: 0 } : {}) },
    );

  const extras = extrasActuales();
  try {
    return { stream: await abrir(extras), extras };
  } catch (e) {
    const tieneExtras = extras.rapido || extras.fallbacks;
    if (!tieneExtras || signal?.aborted) throw e;
    if (e instanceof Anthropic.RateLimitError && extras.rapido) {
      // El modo rápido tiene su propio límite: se sigue en velocidad normal un rato.
      console.warn("[claude] artista: 429 en modo rápido; sigo en velocidad normal");
      rapidoBloqueadoHasta = Date.now() + 60000;
      const normales = { ...extras, rapido: false };
      return { stream: await abrir(normales), extras: normales };
    }
    if (e instanceof Anthropic.BadRequestError) {
      // La cuenta o el modelo no aceptan speed/fallbacks: pedido liso.
      console.warn(`[claude] artista: 400 con extras (${e.message}); sigo sin speed ni fallbacks`);
      sinExtras = true;
      const lisos = { rapido: false, fallbacks: false };
      return { stream: await abrir(lisos), extras: lisos };
    }
    throw e;
  }
}

/** Marca con la que la ruta manda las métricas del servidor al final del stream (comentario HTML inocuo). */
export const MARCA_METRICAS = "<!--lg:m ";

export type MetricasArtistaServidor = {
  proveedor: "claude" | "openai";
  modelo: string;
  rapido: boolean;
  /** ms hasta el primer evento de la API (incluye leer el prompt). */
  primerEventoMs: number;
  /** ms hasta el primer texto (primer evento + lo que haya pensado). */
  primerTextoMs: number;
  totalMs: number;
  uso: UsoClaude;
};

/**
 * Abre el streaming del artista. Espera el encabezado de la respuesta antes de
 * devolver, así un error de clave/modelo/límite sale como error HTTP y no como
 * un stream roto. El stream entrega solo el texto y, al final, una línea con métricas.
 */
export async function claudeStream(
  sistema: string,
  usuario: string,
  reintento: boolean,
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; modelo: string; rapido: boolean }> {
  const t0 = Date.now();
  const { stream: eventos, extras } = await abrirStream(sistema, usuario, reintento, signal);
  const iterador = eventos[Symbol.asyncIterator]();
  const codificador = new TextEncoder();

  let modelo = MODELO_ARTISTA_CLAUDE;
  let primerEventoMs = 0;
  let primerTextoMs = 0;
  let motivo: string | null = null;
  let hayTexto = false;
  const u: UsoClaude = { cacheLeidos: 0, cacheEscritos: 0, entrada: 0, salida: 0 };

  const stream = new ReadableStream<Uint8Array>({
    async pull(controlador) {
      try {
        while (true) {
          const { value: ev, done } = await iterador.next();
          if (done) {
            if (motivo === "refusal") throw new Error("Claude rechazó el pedido de la slide");
            if (!hayTexto) throw new Error(`Claude no devolvió código (${motivo ?? "sin motivo"})`);
            const metricas: MetricasArtistaServidor = {
              proveedor: "claude",
              modelo,
              rapido: extras.rapido,
              primerEventoMs,
              primerTextoMs,
              totalMs: Date.now() - t0,
              uso: u,
            };
            console.log(`[claude] artista ${JSON.stringify(metricas)}`);
            controlador.enqueue(codificador.encode(`\n${MARCA_METRICAS}${JSON.stringify(metricas)}-->`));
            controlador.close();
            return;
          }
          primerEventoMs ||= Date.now() - t0;
          if (ev.type === "message_start") {
            modelo = ev.message.model;
            Object.assign(u, uso(ev.message.usage));
          } else if (ev.type === "message_delta") {
            motivo = ev.delta.stop_reason ?? motivo;
            u.salida = ev.usage.output_tokens ?? u.salida;
          } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta" && ev.delta.text) {
            primerTextoMs ||= Date.now() - t0;
            hayTexto = true;
            controlador.enqueue(codificador.encode(ev.delta.text));
            return;
          }
        }
      } catch (e) {
        controlador.error(e);
      }
    },
    cancel() {
      eventos.controller.abort();
    },
  });
  return { stream, modelo, rapido: extras.rapido };
}

/* ------------------------------------------------------------------ */
/* Precalentado                                                        */
/* ------------------------------------------------------------------ */

/**
 * Escribe en caché el prompt del artista sin generar nada (max_tokens: 0), con los
 * mismos parámetros que el pedido real: la primera slide de la charla ya lee de caché.
 */
export async function calentarArtista(sistema: string): Promise<UsoClaude> {
  const extras = extrasActuales();
  const r = await claude().messages.create(
    { ...parametrosArtista(sistema, "calentando", false, extras), max_tokens: 0 },
    { timeout: 15000 },
  );
  return uso(r.usage);
}
