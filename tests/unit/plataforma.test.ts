import { describe, expect, it, vi } from "vitest";
import { leerEnvCliente } from "@/env/cliente";
import { ErrorEntorno, leerEnvServidor } from "@/env/servidor";
import { resumirLatencias, type Evento } from "@/observabilidad/registro";
import { limitarSalida } from "@/server/salida";
import { firmarSesion, igualSeguro, verificarSesion } from "@/server/sesion";
import { LimitadorTasa } from "@/server/tasa";
import { MAX_AUDIO_BYTES, revisarTranscripcion } from "@/server/transcripcion";

describe("entorno del servidor", () => {
  const SECRETO = "x".repeat(40);

  it("en desarrollo anda sin nada cargado", () => {
    expect(leerEnvServidor({})).toMatchObject({ NODE_ENV: "development" });
  });

  it("en producción falla con un mensaje que dice qué variable cargar", () => {
    expect(() => leerEnvServidor({ NODE_ENV: "production" })).toThrow(ErrorEntorno);
    expect(() => leerEnvServidor({ NODE_ENV: "production" })).toThrow(/LIVEGUIDE_SESSION_SECRET: falta en producción/);
    expect(leerEnvServidor({ NODE_ENV: "production", LIVEGUIDE_SESSION_SECRET: SECRETO }).LIVEGUIDE_SESSION_SECRET).toBe(SECRETO);
  });

  it("junta todos los problemas en un solo error", () => {
    try {
      leerEnvServidor({ LIVEGUIDE_SESSION_SECRET: "corto", LIVEGUIDE_STUDIO_KEY: "abc", LIVEGUIDE_RL_ARTISTA_MIN: "muchos" });
      expect.unreachable();
    } catch (e) {
      expect((e as ErrorEntorno).problemas).toHaveLength(3);
      expect((e as Error).message).toContain("LIVEGUIDE_SESSION_SECRET: tiene que tener al menos 32 caracteres");
    }
  });

  it("un valor vacío (copiado de .env.example) cuenta como no definido", () => {
    const env = leerEnvServidor({ OPENAI_API_KEY: "", LIVEGUIDE_SESSION_SECRET: "  ", LIVEGUIDE_IA_APAGADA: "" });
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.LIVEGUIDE_SESSION_SECRET).toBeUndefined();
    expect(env.LIVEGUIDE_IA_APAGADA).toBeUndefined();
  });

  it("convierte banderas y números", () => {
    const env = leerEnvServidor({ LIVEGUIDE_IA_APAGADA: "true", LIVEGUIDE_RL_DECIDIR_MIN: "45" });
    expect(env.LIVEGUIDE_IA_APAGADA).toBe(true);
    expect(env.LIVEGUIDE_RL_DECIDIR_MIN).toBe(45);
    expect(leerEnvServidor({ LIVEGUIDE_IA_APAGADA: "0" }).LIVEGUIDE_IA_APAGADA).toBe(false);
  });
});

describe("entorno del cliente", () => {
  it("acepta no tener Supabase (público apagado) o tener las dos variables", () => {
    expect(leerEnvCliente({})).toEqual({});
    const ok = { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k".repeat(40) };
    expect(leerEnvCliente(ok)).toEqual(ok);
  });

  it("falla claro si falta una de las dos o la URL está mal", () => {
    expect(() => leerEnvCliente({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" })).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY: falta/);
    expect(() => leerEnvCliente({ NEXT_PUBLIC_SUPABASE_URL: "abc", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k".repeat(40) })).toThrow(/URL/);
  });
});

describe("token de sesión", () => {
  const SECRETO = "secreto-de-prueba-con-mas-de-32-caracteres";
  const ahora = 1_800_000_000_000;

  it("firma y verifica, conservando rol, sid y vencimiento (12 h)", async () => {
    const { token, sesion } = await firmarSesion(SECRETO, { rol: "p" }, ahora);
    expect(token).toMatch(/^v1\.p\.[\w-]{16}\.\d{10}\.[\w-]{43}$/);
    expect(sesion.vence).toBe(ahora / 1000 + 12 * 3600);
    expect(await verificarSesion(SECRETO, token, ahora + 1000)).toEqual(sesion);
  });

  it("rechaza tokens alterados, de otro secreto, vencidos o con forma rara", async () => {
    const { token } = await firmarSesion(SECRETO, { rol: "e", sid: "sid-fijo-0001" }, ahora);
    const partes = token.split(".");
    const alterados = [
      token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA"),
      [partes[0], "p", ...partes.slice(2)].join("."),
      [...partes.slice(0, 3), String(Number(partes[3]) + 9999), partes[4]].join("."),
      `${token}.extra`,
      "",
      "v1.e.sid.123",
      "x".repeat(500),
    ];
    for (const t of alterados) expect(await verificarSesion(SECRETO, t, ahora)).toBeNull();
    expect(await verificarSesion(SECRETO, undefined, ahora)).toBeNull();
    expect(await verificarSesion(`${SECRETO}!`, token, ahora)).toBeNull();
    expect(await verificarSesion(SECRETO, token, ahora + 12 * 3600_000)).toBeNull();
    expect(await verificarSesion(SECRETO, token, ahora + 12 * 3600_000 - 1000)).not.toBeNull();
  });

  it("igualSeguro compara textos completos", () => {
    expect(igualSeguro("llave-123", "llave-123")).toBe(true);
    expect(igualSeguro("llave-123", "llave-124")).toBe(false);
    expect(igualSeguro("llave", "llave-123")).toBe(false);
    expect(igualSeguro("", "")).toBe(true);
  });
});

describe("LimitadorTasa", () => {
  it("cuenta por clave dentro de la ventana y se reinicia al vencer", () => {
    const l = new LimitadorTasa();
    expect(l.tocar("a", 2, 1000, 0)).toMatchObject({ ok: true, cuenta: 1 });
    expect(l.tocar("a", 2, 1000, 500).ok).toBe(true);
    expect(l.tocar("a", 2, 1000, 900)).toMatchObject({ ok: false, cuenta: 3, reintentarEnS: 1 });
    expect(l.tocar("b", 2, 1000, 900).ok).toBe(true);
    expect(l.tocar("a", 2, 1000, 1000)).toMatchObject({ ok: true, cuenta: 1 });
  });

  it("no crece sin techo aunque le lleguen claves infinitas", () => {
    const l = new LimitadorTasa(100);
    for (let i = 0; i < 5000; i++) l.tocar(`ip-${i}`, 1, 60_000, i);
    expect(l.claves).toBeLessThanOrEqual(100);
  });
});

describe("limitarSalida", () => {
  const codificar = (s: string) => new TextEncoder().encode(s);
  const leer = async (s: ReadableStream<Uint8Array>) => new TextDecoder().decode(await new Response(s).arrayBuffer());

  it("no toca un stream que entra en el tope", async () => {
    const origen = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(codificar("hola "));
        c.enqueue(codificar("mundo"));
        c.close();
      },
    });
    expect(await leer(limitarSalida(origen, 100))).toBe("hola mundo");
  });

  it("corta justo en el tope y cancela el origen para que el modelo deje de generar", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let cancelado = false;
    let enviados = 0;
    const infinito = new ReadableStream<Uint8Array>({
      pull(c) {
        enviados++;
        c.enqueue(codificar("abcdefghij"));
      },
      cancel() {
        cancelado = true;
      },
    });
    const texto = await leer(limitarSalida(infinito, 25));
    expect(texto).toBe("abcdefghijabcdefghijabcde");
    expect(cancelado).toBe(true);
    expect(enviados).toBeLessThan(10);
    vi.restoreAllMocks();
  });

  it("si el cliente se va, cancela el origen", async () => {
    let cancelado = false;
    const origen = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(codificar("x"));
      },
      cancel() {
        cancelado = true;
      },
    });
    const lector = limitarSalida(origen, 1000).getReader();
    await lector.read();
    await lector.cancel();
    expect(cancelado).toBe(true);
  });
});

describe("revisarTranscripcion", () => {
  const audio = (bytes: number, tipo = "audio/mpeg", nombre = "charla.mp3") => new File([new Uint8Array(bytes)], nombre, { type: tipo });

  it("acepta un audio normal con un motor conocido", () => {
    expect(revisarTranscripcion(audio(1000), "openai")).toBeNull();
    expect(revisarTranscripcion(audio(1000, ""), "elevenlabs")).toBeNull();
  });

  it("rechaza motor desconocido, archivo vacío, que no es audio o demasiado grande", async () => {
    const error = async (r: Response | null) => (r ? `${r.status}: ${(await r.json()).error}` : "ok");
    expect(await error(revisarTranscripcion(audio(1000), "rm -rf"))).toMatch(/^400: motor inválido/);
    expect(await error(revisarTranscripcion(audio(0), "openai"))).toMatch(/vacío/);
    expect(await error(revisarTranscripcion(audio(1000, "text/html"), "openai"))).toMatch(/no es de audio/);
    const grande = audio(1);
    Object.defineProperty(grande, "size", { value: MAX_AUDIO_BYTES + 1 });
    expect(await error(revisarTranscripcion(grande, "openai"))).toMatch(/25 MB/);
  });

  it("en Vercel no deja ejecutar Whisper local", async () => {
    expect(revisarTranscripcion(audio(1000), "whisper-local")).toBeNull();
    vi.stubEnv("VERCEL", "1");
    expect(revisarTranscripcion(audio(1000), "whisper-local")?.status).toBe(400);
    vi.unstubAllEnvs();
  });
});

describe("resumirLatencias", () => {
  const e = (nombre: string, ms: number, tipo: Evento["tipo"] = "latencia"): Evento => ({ t: 0, tipo, nombre, ms });

  it("agrupa por nombre con mediana, p95 y fallas de la API", () => {
    const lista = [
      ...Array.from({ length: 20 }, (_, i) => e("/api/decidir", (i + 1) * 100)),
      e("/api/decidir", 50, "error"),
      e("/api/artista", 9000),
      e("js", 0, "error"),
      { t: 0, tipo: "nav", nombre: "carga", ms: 300 } satisfies Evento,
    ];
    expect(resumirLatencias(lista)).toEqual([
      { nombre: "/api/artista", n: 1, p50: 9000, p95: 9000, errores: 0 },
      { nombre: "/api/decidir", n: 20, p50: 1000, p95: 1900, errores: 1 },
    ]);
  });

  it("sin eventos devuelve vacío", () => {
    expect(resumirLatencias([])).toEqual([]);
  });
});
