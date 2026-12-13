import "server-only";
import type { Brief } from "./brief";
import {
  calentarArtista,
  claudeJson,
  claudeStream,
  hayClaude,
  MODELO_ARTISTA_CLAUDE,
  MODELO_DIRECTOR_CLAUDE,
  type UsoClaude,
} from "./claude";
import { chatJson, chatStream, ErrorConfig, ESFUERZO_ARTISTA, MODELO_ARTISTA, MODELO_DECISOR } from "./openai";
import {
  ESQUEMA_LECTURA,
  ESQUEMA_VISUAL,
  SISTEMA_VISUAL,
  mensajeArtista,
  mensajeDirector,
  SISTEMA_ARTISTA,
  SISTEMA_DIRECTOR,
} from "./prompts";

/**
 * Elige el proveedor de IA: Claude si hay clave (ANTHROPIC_API_KEY o CLAUDE_API_KEY);
 * si no, OpenAI. Si Claude falla antes de responder y hay clave de OpenAI, se usa
 * OpenAI como respaldo para que la charla no se quede sin slide.
 */

export type Proveedor = "claude" | "openai";

const hayOpenAI = () => Boolean(process.env.OPENAI_API_KEY);

function exigirAlgunaClave() {
  if (!hayClaude() && !hayOpenAI()) {
    throw new ErrorConfig("Falta ANTHROPIC_API_KEY (o OPENAI_API_KEY como respaldo)");
  }
}

export function proveedorActivo(): { proveedor: Proveedor | null; director: string; artista: string } {
  if (hayClaude()) return { proveedor: "claude", director: MODELO_DIRECTOR_CLAUDE, artista: MODELO_ARTISTA_CLAUDE };
  if (hayOpenAI()) return { proveedor: "openai", director: MODELO_DECISOR, artista: MODELO_ARTISTA };
  return { proveedor: null, director: "", artista: "" };
}

type EntradaDirector = Parameters<typeof mensajeDirector>[0];
type EntradaArtista = Parameters<typeof mensajeArtista>[0];

/** Proveedor pedido desde la mesa de pruebas. Sin clave para el pedido, se usa el otro. */
export type Preferido = "gpt" | "claude";

export async function leerDirector(
  entrada: EntradaDirector,
  preferido: Preferido = "claude",
): Promise<{ crudo: unknown; proveedor: Proveedor; modelo: string; uso: UsoClaude | null }> {
  exigirAlgunaClave();
  const usuario = mensajeDirector(entrada);
  const sistema = entrada.escena ? SISTEMA_VISUAL : SISTEMA_DIRECTOR;
  const esquema = entrada.escena ? ESQUEMA_VISUAL : ESQUEMA_LECTURA;
  const conOpenAI = async () => ({
    crudo: await chatJson(
      MODELO_DECISOR,
      [
        { role: "system", content: sistema },
        { role: "user", content: usuario },
      ],
      "lectura_director",
      esquema,
    ),
    proveedor: "openai" as const,
    modelo: MODELO_DECISOR,
    uso: null,
  });
  if (!hayClaude() || (preferido === "gpt" && hayOpenAI())) return conOpenAI();
  try {
    const r = await claudeJson(sistema, usuario, esquema);
    return { ...r, proveedor: "claude" };
  } catch (e) {
    if (!hayOpenAI()) throw e;
    console.warn(`[ia] director: Claude falló (${(e as Error).message}); respaldo OpenAI`);
    return conOpenAI();
  }
}

export async function escribirArtista(
  entrada: EntradaArtista,
  signal?: AbortSignal,
  preferido: Preferido = "claude",
): Promise<{ stream: ReadableStream<Uint8Array>; proveedor: Proveedor; modelo: string; rapido: boolean }> {
  exigirAlgunaClave();
  const usuario = mensajeArtista(entrada);
  const conOpenAI = async () => ({
    stream: await chatStream(
      MODELO_ARTISTA,
      [
        { role: "system", content: SISTEMA_ARTISTA },
        { role: "user", content: usuario },
      ],
      90000,
      ESFUERZO_ARTISTA,
    ),
    proveedor: "openai" as const,
    modelo: MODELO_ARTISTA,
    rapido: false,
  });
  if (!hayClaude() || (preferido === "gpt" && hayOpenAI())) return conOpenAI();
  try {
    const r = await claudeStream(SISTEMA_ARTISTA, usuario, Boolean(entrada.errorAnterior), signal);
    return { ...r, proveedor: "claude" };
  } catch (e) {
    if (!hayOpenAI() || signal?.aborted) throw e;
    console.warn(`[ia] artista: Claude falló (${(e as Error).message}); respaldo OpenAI`);
    return conOpenAI();
  }
}

const BRIEF_VACIO: Brief = {
  contexto: "",
  glosario: [],
  paleta: { fondo: "#000000", texto: "#ffffff", acento: "#ffffff", acento2: "#ffffff" },
};

/**
 * Precalienta antes de la charla: escribe en caché el prompt del artista (sin generar)
 * y hace una lectura mínima del director, que además deja compilado el esquema JSON.
 */
export async function calentar(visual = false) {
  if (!hayClaude()) return { proveedor: proveedorActivo().proveedor, artista: null, director: null };
  const t0 = Date.now();
  const [artista, director] = await Promise.allSettled([
    calentarArtista(SISTEMA_ARTISTA),
    claudeJson(
      visual ? SISTEMA_VISUAL : SISTEMA_DIRECTOR,
      mensajeDirector({
        brief: BRIEF_VACIO,
        lienzo: { temas: [], slides: [], actual: null },
        ventana: "Hola, buenas tardes a todos.",
        nuevo: "",
        segundos: 2,
      }),
      visual ? ESQUEMA_VISUAL : ESQUEMA_LECTURA,
    ).then((r) => r.uso),
  ]);
  const ver = (r: PromiseSettledResult<UsoClaude>) =>
    r.status === "fulfilled" ? r.value : { error: (r.reason as Error).message };
  return { proveedor: "claude" as const, ms: Date.now() - t0, artista: ver(artista), director: ver(director) };
}
