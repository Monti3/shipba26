import { z } from "zod";

/**
 * Variables de entorno del servidor, validadas con Zod en un solo lugar.
 * - `envServidor()` valida una vez y, si algo está mal, tira `ErrorEntorno` con la
 *   lista completa de problemas (qué variable, qué se esperaba).
 * - Nunca importar desde código de cliente: para eso está `@/env/cliente`.
 *
 * Un valor vacío («CLAVE=» copiado de .env.example) cuenta como no definido.
 */

const texto = z.string().trim().min(1);
const entero = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const bandera = z
  .enum(["1", "true", "0", "false"])
  .transform((v) => v === "1" || v === "true");

const EsquemaServidor = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** La define Vercel: production | preview | development. */
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),

    // IA y transcripción (opcionales: sin clave, la ruta responde 501 y queda el modo Simulado).
    OPENAI_API_KEY: texto.optional(),
    OPENAI_MODEL: texto.optional(),
    OPENAI_MODEL_ARTISTA: texto.optional(),
    OPENAI_REASONING_EFFORT: texto.optional(),
    OPENAI_REASONING_EFFORT_ARTISTA: texto.optional(),
    /** Portadas de reels (/api/portada). Por defecto gpt-image-2.6-flare. */
    OPENAI_IMAGE_MODEL: texto.optional(),
    /** low | medium | high | auto. Por defecto medium. */
    OPENAI_IMAGE_QUALITY: z.enum(["low", "medium", "high", "auto"]).optional(),
    ELEVENLABS_API_KEY: texto.optional(),
    /** Modelo de ElevenLabs para archivos y tramos (batch). Por defecto scribe_v2. */
    ELEVENLABS_STT_MODEL: texto.optional(),
    /** Modelo de ElevenLabs en vivo (WebSocket). Por defecto scribe_v2_realtime. */
    ELEVENLABS_REALTIME_MODEL: texto.optional(),
    /** Solo para pruebas (servidor falso): base de la API REST y del WebSocket en vivo. */
    ELEVENLABS_API_URL: z.url({ protocol: /^https?$/ }).optional(),
    ELEVENLABS_REALTIME_URL: z.url({ protocol: /^wss?$/ }).optional(),
    /** Con «0», no se ofrece ElevenLabs en vivo aunque haya clave (queda el batch por tramos). */
    LIVEGUIDE_VOZ_TIEMPO_REAL: bandera.optional(),
    WHISPER_CMD: texto.optional(),
    WHISPER_MODEL: texto.optional(),

    // Protección de las rutas de IA (src/server/guardia.ts).
    /** Firma el token de sesión. Obligatoria en producción. `openssl rand -base64 48`. */
    LIVEGUIDE_SESSION_SECRET: z.string().trim().min(32, "tiene que tener al menos 32 caracteres").optional(),
    /** Opcional: si está, solo quien entra a /vivo?llave=<valor> puede usar la IA. */
    LIVEGUIDE_STUDIO_KEY: z.string().trim().min(8, "tiene que tener al menos 8 caracteres").optional(),
    /** Opcional: orígenes extra permitidos, separados por coma (https://otro.dominio). */
    LIVEGUIDE_ALLOWED_ORIGINS: texto.optional(),
    /** Corte de emergencia: con «1», las rutas de IA responden 503 sin llamar a ningún modelo. */
    LIVEGUIDE_IA_APAGADA: bandera.optional(),
    /** Límites por sesión (por IP es el doble). */
    LIVEGUIDE_RL_DECIDIR_MIN: entero(1, 600).optional(),
    LIVEGUIDE_RL_ARTISTA_MIN: entero(1, 120).optional(),
    LIVEGUIDE_RL_ARTISTA_HORA: entero(1, 5000).optional(),
    /** Portadas: con «1», /api/portada devuelve una imagen de prueba sin llamar a OpenAI. */
    LIVEGUIDE_PORTADA_SIMULADA: bandera.optional(),
    LIVEGUIDE_RL_PORTADA_MIN: entero(1, 60).optional(),
    LIVEGUIDE_RL_PORTADA_HORA: entero(1, 1000).optional(),
  });

export type EnvServidor = z.infer<typeof EsquemaServidor>;

export class ErrorEntorno extends Error {
  constructor(readonly problemas: string[]) {
    super(`Configuración inválida del servidor:\n${problemas.map((p) => `  · ${p}`).join("\n")}`);
    this.name = "ErrorEntorno";
  }
}

/** Valida un objeto tipo `process.env`. Exportada para los tests. */
export function leerEnvServidor(fuente: Record<string, string | undefined>): EnvServidor {
  const limpio: Record<string, string> = {};
  for (const [k, v] of Object.entries(fuente)) {
    if (typeof v === "string" && v.trim() !== "") limpio[k] = v;
  }
  const r = EsquemaServidor.safeParse(limpio);
  if (!r.success) {
    throw new ErrorEntorno(r.error.issues.map((i) => `${i.path.join(".") || "entorno"}: ${i.message}`));
  }
  return r.data;
}

let cache: EnvServidor | null = null;

/** Entorno validado (se calcula una vez por proceso). Tira `ErrorEntorno` si está mal. */
export function envServidor(): EnvServidor {
  cache ??= leerEnvServidor(process.env);
  return cache;
}

/** Igual que `envServidor`, pero devuelve los problemas en vez de tirar. */
export function revisarEnvServidor(): { ok: true; env: EnvServidor } | { ok: false; problemas: string[] } {
  try {
    return { ok: true, env: envServidor() };
  } catch (e) {
    if (e instanceof ErrorEntorno) return { ok: false, problemas: e.problemas };
    throw e;
  }
}
