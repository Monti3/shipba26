import "server-only";

/** Llamadas mínimas a OpenAI con fetch (sin SDK). Solo corre en el servidor. */

const URL_CHAT = "https://api.openai.com/v1/chat/completions";

export const MODELO_DECISOR = process.env.OPENAI_MODEL || "gpt-5.4-mini";
export const MODELO_ARTISTA =
  process.env.OPENAI_MODEL_ARTISTA || process.env.OPENAI_MODEL || "gpt-5.4-mini";

type Mensaje = { role: "system" | "user" | "assistant"; content: string };

function cuerpoBase(modelo: string, mensajes: Mensaje[], esfuerzo?: string) {
  const cuerpo: Record<string, unknown> = { model: modelo, messages: mensajes };
  // GPT-5: el director va sin razonar (rápido); el artista razona un poco (código que no rompa).
  if (modelo.startsWith("gpt-5") || /^o\d/.test(modelo)) {
    cuerpo.reasoning_effort = esfuerzo ?? process.env.OPENAI_REASONING_EFFORT ?? "none";
  }
  return cuerpo;
}

export const ESFUERZO_ARTISTA = process.env.OPENAI_REASONING_EFFORT_ARTISTA || "low";

function cabeceras() {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave) throw new ErrorConfig("Falta OPENAI_API_KEY (en tu compu: .env.local; en Vercel: Environment Variables del entorno de este deploy, y redeploy)");
  return {
    Authorization: `Bearer ${clave}`,
    "Content-Type": "application/json",
  };
}

export class ErrorConfig extends Error {}

/** Respuesta JSON con esquema estricto. */
export async function chatJson(
  modelo: string,
  mensajes: Mensaje[],
  nombre: string,
  esquema: Record<string, unknown>,
  timeoutMs = 20000,
): Promise<unknown> {
  const res = await fetch(URL_CHAT, {
    method: "POST",
    headers: cabeceras(),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      ...cuerpoBase(modelo, mensajes),
      response_format: {
        type: "json_schema",
        json_schema: { name: nombre, strict: true, schema: esquema },
      },
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const datos = await res.json();
  const contenido = datos.choices?.[0]?.message?.content;
  if (typeof contenido !== "string") throw new Error("OpenAI devolvió una respuesta vacía");
  return JSON.parse(contenido);
}

/**
 * Texto en streaming: devuelve un ReadableStream con solo el texto generado,
 * para reenviarlo tal cual al navegador.
 */
export async function chatStream(
  modelo: string,
  mensajes: Mensaje[],
  timeoutMs = 90000,
  esfuerzo?: string,
): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(URL_CHAT, {
    method: "POST",
    headers: cabeceras(),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ ...cuerpoBase(modelo, mensajes, esfuerzo), stream: true }),
  });
  if (!res.ok || !res.body) {
    throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  }

  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const codificador = new TextEncoder();
  let resto = "";

  return new ReadableStream<Uint8Array>({
    async pull(controlador) {
      while (true) {
        const { value, done } = await lector.read();
        if (done) {
          controlador.close();
          return;
        }
        resto += value;
        const lineas = resto.split("\n");
        resto = lineas.pop() ?? "";
        let emitido = false;
        for (const linea of lineas) {
          const l = linea.trim();
          if (!l.startsWith("data:")) continue;
          const dato = l.slice(5).trim();
          if (dato === "[DONE]") continue;
          try {
            const trozo = JSON.parse(dato).choices?.[0]?.delta?.content;
            if (trozo) {
              controlador.enqueue(codificador.encode(trozo));
              emitido = true;
            }
          } catch {
            // línea incompleta o de control: se ignora
          }
        }
        if (emitido) return;
      }
    },
    cancel() {
      lector.cancel().catch(() => {});
    },
  });
}
