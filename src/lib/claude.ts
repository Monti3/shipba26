import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ErrorConfig } from "./openai";

/**
 * Claude (Anthropic) como alternativa a GPT para el director y el artista.
 * Usa el SDK oficial; la clave sale de ANTHROPIC_API_KEY.
 */

type Esfuerzo = "low" | "medium" | "high" | "xhigh" | "max";
type Mensaje = { role: "system" | "user"; content: string };

export const MODELO_CLAUDE_DECISOR = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const MODELO_CLAUDE_ARTISTA =
  process.env.ANTHROPIC_MODEL_ARTISTA || process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
// El director tiene que contestar rápido; el artista escribe código que no puede romperse.
const ESFUERZO_DECISOR = (process.env.ANTHROPIC_EFFORT || "low") as Esfuerzo;
const ESFUERZO_ARTISTA = (process.env.ANTHROPIC_EFFORT_ARTISTA || "medium") as Esfuerzo;

// Modelos que aceptan `fallbacks: "default"`: si el modelo rechaza una petición por sus
// clasificadores de seguridad, la API la reintenta sola con otro modelo en la misma llamada.
const CON_FALLBACK = ["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"];

let cliente: Anthropic | null = null;

function clienteClaude(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ErrorConfig(
      "Falta ANTHROPIC_API_KEY (en tu compu: .env.local; en Vercel: Environment Variables del entorno de este deploy, y redeploy)",
    );
  }
  cliente ??= new Anthropic();
  return cliente;
}

export function hayClaveClaude() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function separar(mensajes: Mensaje[]) {
  return {
    system: mensajes.filter((m) => m.role === "system").map((m) => m.content).join("\n\n"),
    messages: mensajes
      .filter((m) => m.role === "user")
      .map((m) => ({ role: "user" as const, content: m.content })),
  };
}

function conFallback(modelo: string) {
  return CON_FALLBACK.includes(modelo)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};
}

function textoDe(contenido: Anthropic.Beta.BetaContentBlock[]) {
  return contenido
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

function revisarFin(stop: string | null) {
  if (stop === "refusal") throw new Error("Claude no quiso responder (rechazo de seguridad)");
  if (stop === "max_tokens") throw new Error("Claude se quedó sin tokens antes de terminar");
}

/**
 * Structured outputs de Claude documenta `anyOf` pero no los tipos en lista
 * (`type: ["object", "null"]`): se reescriben como anyOf con null.
 */
export function esquemaParaClaude(esquema: unknown): unknown {
  if (Array.isArray(esquema)) return esquema.map(esquemaParaClaude);
  if (!esquema || typeof esquema !== "object") return esquema;
  const salida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(esquema)) {
    salida[k] = k === "enum" || k === "required" ? v : esquemaParaClaude(v);
  }
  const tipo = salida.type;
  if (Array.isArray(tipo)) {
    const { type: _omitido, ...resto } = salida;
    void _omitido;
    return {
      anyOf: tipo.map((t) => (t === "null" ? { type: "null" } : { ...resto, type: t })),
    };
  }
  return salida;
}

/** Respuesta JSON validada contra un esquema (structured outputs). */
export async function claudeJson(
  modelo: string,
  mensajes: Mensaje[],
  esquema: Record<string, unknown>,
  timeoutMs = 30000,
): Promise<unknown> {
  const { system, messages } = separar(mensajes);
  const r = await clienteClaude().beta.messages.create(
    {
      model: modelo,
      max_tokens: 8000,
      system,
      messages,
      output_config: { effort: ESFUERZO_DECISOR, format: { type: "json_schema", schema: esquemaParaClaude(esquema) as Record<string, unknown> } },
      ...conFallback(modelo),
    },
    { timeout: timeoutMs, maxRetries: 1 },
  );
  revisarFin(r.stop_reason);
  const texto = textoDe(r.content);
  if (!texto) throw new Error("Claude devolvió una respuesta vacía");
  return JSON.parse(texto);
}

/** Texto en streaming: un ReadableStream con solo el texto generado. */
export function claudeStream(modelo: string, mensajes: Mensaje[], timeoutMs = 120000): ReadableStream<Uint8Array> {
  const { system, messages } = separar(mensajes);
  const stream = clienteClaude().beta.messages.stream(
    {
      model: modelo,
      max_tokens: 32000,
      system,
      messages,
      output_config: { effort: ESFUERZO_ARTISTA },
      ...conFallback(modelo),
    },
    { timeout: timeoutMs, maxRetries: 1 },
  );
  const codificador = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controlador) {
      try {
        for await (const evento of stream) {
          if (evento.type === "content_block_delta" && evento.delta.type === "text_delta") {
            controlador.enqueue(codificador.encode(evento.delta.text));
          }
        }
        const final = await stream.finalMessage();
        revisarFin(final.stop_reason);
        controlador.close();
      } catch (e) {
        controlador.error(e);
      }
    },
    cancel() {
      stream.abort();
    },
  });
}

export const ESFUERZOS_CLAUDE = { decisor: ESFUERZO_DECISOR, artista: ESFUERZO_ARTISTA };
