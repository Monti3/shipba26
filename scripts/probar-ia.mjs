#!/usr/bin/env node
/**
 * Prueba las rutas de IA sin claves: levanta una API de Claude falsa (Messages API,
 * JSON y SSE), arranca Next apuntando a ella (ANTHROPIC_BASE_URL) y llama a las rutas
 * reales /api/decidir, /api/artista y /api/calentar.
 *
 * Valida: salida estructurada del director y su respaldo, streaming del artista trozo
 * a trozo, línea de métricas, prompt en caché, modo rápido + fallbacks y sus degradaciones,
 * rechazo a mitad de stream y errores antes de empezar.
 *
 *   node scripts/probar-ia.mjs            (usa `next dev`)
 *   node scripts/probar-ia.mjs --start    (usa `next start`; requiere `pnpm build` antes)
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as dormir } from "node:timers/promises";

const PUERTO_FALSO = 4599;
const PUERTO_APP = 3399;
const APP = `http://127.0.0.1:${PUERTO_APP}`;

const CODIGO = `<script type="module">
import * as THREE from 'three';
import * as LG from 'lg-kit';
LG.titulo('Bypass coronario', 'Un puente para la sangre');
const esc = LG.escena3d({ zona: 'derecha' });
const corazon = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 32), LG.material('acento'));
esc.agregar(corazon);
LG.controles([{ tipo: 'boton', etiqueta: 'Antes / después', alClick: () => {} }]);
</script>`;

const LECTURA = {
  tema: "Bypass coronario",
  tipo: "mecanismo",
  accion: "nueva",
  titulo: "Cómo funciona un bypass",
  idea: "Un injerto lleva la sangre por un camino nuevo que esquiva la arteria tapada.",
  puntos: ["Arteria tapada", "Injerto", "La sangre vuelve a pasar"],
  dato: null,
  visual_rico: true,
  visual_idea: "Corazón 3D con una coronaria tapada y el injerto; botón antes/después.",
  confianza: 0.86,
};

/* ---------------- API falsa ---------------- */
const pedidos = [];
/** Comportamiento del próximo pedido (lo cambia cada caso). */
let plan = {};

const mensaje = (modelo, texto, extra = {}) => ({
  id: "msg_prueba",
  type: "message",
  role: "assistant",
  model: modelo,
  content: texto == null ? [] : [{ type: "text", text: texto }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 80, output_tokens: 120, cache_read_input_tokens: 1400, cache_creation_input_tokens: 0 },
  ...extra,
});

const error = (res, estado, tipo, texto) => {
  res.writeHead(estado, { "content-type": "application/json" });
  res.end(JSON.stringify({ type: "error", error: { type: tipo, message: texto } }));
};

const falsa = createServer(async (req, res) => {
  let crudo = "";
  for await (const trozo of req) crudo += trozo;
  const cuerpo = crudo ? JSON.parse(crudo) : {};
  pedidos.push({ url: req.url, cabeceras: req.headers, cuerpo });

  if (plan.sinClave) return error(res, 401, "authentication_error", "invalid x-api-key");
  if (plan.limiteRapido && cuerpo.speed === "fast") return error(res, 429, "rate_limit_error", "fast mode rate limit");
  if (plan.rechazaExtras && (cuerpo.speed || cuerpo.fallbacks)) {
    return error(res, 400, "invalid_request_error", "speed: Extra inputs are not permitted");
  }
  if (plan.rechazaFormato && cuerpo.output_config?.format) {
    return error(res, 400, "invalid_request_error", "output_config.format.schema: unsupported");
  }

  if (cuerpo.max_tokens === 0) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(
      JSON.stringify(
        mensaje(cuerpo.model, null, {
          stop_reason: "max_tokens",
          usage: { input_tokens: 4, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 1400 },
        }),
      ),
    );
  }

  if (!cuerpo.stream) {
    const texto = plan.textoDirector ?? JSON.stringify(LECTURA);
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(mensaje(cuerpo.model, texto)));
  }

  // Streaming: primero un bloque de razonamiento vacío (como Opus 5.5), después el texto de a trozos.
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const ev = (tipo, datos) => res.write(`event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, ...datos })}\n\n`);
  ev("message_start", { message: mensaje(cuerpo.model, null, { stop_reason: null, usage: { input_tokens: 90, output_tokens: 1, cache_read_input_tokens: 1400, cache_creation_input_tokens: 0 } }) });
  ev("content_block_start", { index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
  ev("content_block_delta", { index: 0, delta: { type: "signature_delta", signature: "firma" } });
  ev("content_block_stop", { index: 0 });
  ev("ping", {});
  ev("content_block_start", { index: 1, content_block: { type: "text", text: "" } });
  const texto = plan.rechazo ? CODIGO.slice(0, 60) : CODIGO;
  // Trozos que parten caracteres multibyte y líneas, como en la vida real.
  for (let i = 0; i < texto.length; i += 23) {
    ev("content_block_delta", { index: 1, delta: { type: "text_delta", text: texto.slice(i, i + 23) } });
    await dormir(15);
  }
  ev("content_block_stop", { index: 1 });
  ev("message_delta", {
    delta: { stop_reason: plan.rechazo ? "refusal" : "end_turn", stop_sequence: null },
    usage: { output_tokens: 310 },
  });
  ev("message_stop", {});
  res.end();
});

/* ---------------- utilidades ---------------- */
let fallas = 0;
function ver(condicion, texto) {
  console.log(`  ${condicion ? "✓" : "✗"} ${texto}`);
  if (!condicion) fallas++;
}
async function caso(nombre, nuevoPlan, f) {
  console.log(`\n${nombre}`);
  plan = nuevoPlan;
  pedidos.length = 0;
  try {
    await f();
  } catch (e) {
    fallas++;
    console.log(`  ✗ excepción: ${e.message}`);
  }
}
const json = (ruta, cuerpo) =>
  fetch(`${APP}${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

const brief = {
  contexto: "Charla de divulgación sobre el bypass coronario.",
  glosario: ["bypass coronario"],
  paleta: { fondo: "#05060A", texto: "#F3F6F8", acento: "#D4FF3A", acento2: "#2EFFB0" },
};
const entradaDirector = {
  brief,
  lienzo: { temas: [], slides: [], actual: null },
  ventana: "Hoy les quiero contar cómo funciona un bypass coronario.",
  nuevo: "cómo funciona un bypass coronario.",
  segundos: 6,
};
const entradaArtista = {
  brief,
  titulo: LECTURA.titulo,
  idea: LECTURA.idea,
  visualIdea: LECTURA.visual_idea,
  transcripcion: entradaDirector.ventana,
  errorAnterior: null,
  codigoAnterior: null,
};

async function leerStream(res) {
  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const t0 = performance.now();
  const trozos = [];
  let texto = "";
  let fallo = null;
  try {
    while (true) {
      const { value, done } = await lector.read();
      if (done) break;
      trozos.push(performance.now() - t0);
      texto += value;
    }
  } catch (e) {
    fallo = e;
  }
  return { texto, trozos, fallo };
}

/* ---------------- corrida ---------------- */
await new Promise((ok) => falsa.listen(PUERTO_FALSO, "127.0.0.1", ok));
const modoStart = process.argv.includes("--start");
const entorno = { ...process.env };
for (const k of ["OPENAI_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_MODEL_ARTISTA", "ANTHROPIC_MODEL_DIRECTOR", "ANTHROPIC_SPEED_ARTISTA", "ANTHROPIC_FALLBACKS"]) delete entorno[k];
// Sin pnpm de por medio: así al terminar se cierra el servidor y no queda el puerto tomado.
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", modoStart ? "start" : "dev", "-p", String(PUERTO_APP)], {
  env: { ...entorno, ANTHROPIC_API_KEY: "sk-ant-prueba", ANTHROPIC_BASE_URL: `http://127.0.0.1:${PUERTO_FALSO}` },
  stdio: ["ignore", "pipe", "pipe"],
});
let salidaNext = "";
next.stdout.on("data", (d) => (salidaNext += d));
next.stderr.on("data", (d) => (salidaNext += d));
const cerrar = () => {
  next.kill("SIGTERM");
  falsa.close();
};
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => (cerrar(), process.exit(130)));

try {
  console.log(`Esperando a Next (${modoStart ? "start" : "dev"}) en ${APP}…`);
  for (let i = 0; ; i++) {
    if (next.exitCode != null) throw new Error(`Next terminó solo:\n${salidaNext}`);
    try {
      await fetch(APP, { signal: AbortSignal.timeout(20000) });
      break;
    } catch {
      if (i > 90) throw new Error(`Next no arrancó:\n${salidaNext}`);
      await dormir(1000);
    }
  }

  await caso("1. Director: JSON con esquema (Claude)", {}, async () => {
    const res = await json("/api/decidir", entradaDirector);
    const d = await res.json();
    const p = pedidos[0]?.cuerpo ?? {};
    ver(res.status === 200, `HTTP 200 (${res.status}${d.error ? `: ${d.error}` : ""})`);
    ver(d.proveedor === "claude" && d.modelo === "claude-haiku-5-5", `proveedor y modelo: ${d.proveedor} · ${d.modelo}`);
    ver(d.lectura?.titulo === LECTURA.titulo && d.lectura?.visual_rico === true, "lectura validada con Zod");
    ver(typeof d.ms === "number" && d.cache?.leidos === 1400, `ms del servidor (${d.ms}) y caché leída (${d.cache?.leidos})`);
    ver(p.output_config?.format?.type === "json_schema" && p.output_config.format.schema?.required?.includes("visual_rico"), "pide output_config.format json_schema con el esquema de prompts.ts");
    ver(p.thinking?.type === "disabled" && p.output_config?.effort === "low", "Haiku sin razonar, effort low");
    ver(p.system?.[0]?.cache_control?.type === "ephemeral", "prompt del director con cache_control");
    ver(!("temperature" in p) && !("top_p" in p), "sin parámetros de muestreo");
  });

  await caso("2. Director: JSON inválido de la IA → 502", { textoDirector: '{"tema": "x"}' }, async () => {
    const res = await json("/api/decidir", entradaDirector);
    ver(res.status === 502 && /inválido/.test((await res.json()).error), "502 con detalle de Zod");
  });

  await caso("3. Artista: streaming de Opus con modo rápido, fallbacks y caché", {}, async () => {
    const res = await json("/api/artista", entradaArtista);
    const { texto, trozos, fallo } = await leerStream(res);
    const p = pedidos[0] ?? {};
    const i = texto.lastIndexOf("<!--lg:m ");
    const m = i >= 0 ? JSON.parse(texto.slice(i + 9).replace(/-->\s*$/, "")) : null;
    ver(res.status === 200 && !fallo, `HTTP 200 y stream completo (${res.status})`);
    ver(res.headers.get("x-proveedor") === "claude" && res.headers.get("x-modelo") === "claude-opus-5-5", `cabeceras: ${res.headers.get("x-proveedor")} · ${res.headers.get("x-modelo")} · rápido ${res.headers.get("x-rapido")}`);
    ver(texto.slice(0, i).trimEnd() === CODIGO, "el código llega íntegro (sin el razonamiento ni eventos de control)");
    ver(trozos.length >= 5 && trozos.at(-1) - trozos[0] > 100, `llega de a poco: ${trozos.length} trozos en ${Math.round(trozos.at(-1) - trozos[0])} ms`);
    ver(m?.uso?.cacheLeidos === 1400 && m?.uso?.salida === 310 && m?.primerTextoMs > 0, `línea de métricas: ${JSON.stringify(m)}`);
    ver(p.cuerpo?.model === "claude-opus-5-5" && p.cuerpo?.stream === true, "modelo claude-opus-5-5, stream");
    ver(p.cuerpo?.thinking?.type === "adaptive" && p.cuerpo?.output_config?.effort === "low", "thinking adaptive, effort low");
    ver(p.cuerpo?.speed === "fast", "speed: fast");
    ver(p.cuerpo?.fallbacks === "default" && /server-side-fallback-2026-07-01/.test(p.cabeceras?.["anthropic-beta"] ?? ""), "fallbacks: default + cabecera beta");
    ver(p.cuerpo?.system?.[0]?.cache_control?.type === "ephemeral" && p.cuerpo.system[0].text.includes("lg-kit"), "prompt del artista (kit) con cache_control");
    ver(typeof p.cuerpo?.messages?.[0]?.content === "string" && p.cuerpo.messages[0].content.includes(LECTURA.titulo), "lo variable va en el mensaje de usuario");
  });

  await caso("4. Precalentado: max_tokens 0 para el artista + lectura mínima del director", {}, async () => {
    const res = await json("/api/calentar");
    const d = await res.json();
    const artista = pedidos.find((x) => x.cuerpo.max_tokens === 0)?.cuerpo;
    const director = pedidos.find((x) => x.cuerpo.output_config?.format)?.cuerpo;
    ver(res.status === 200 && d.proveedor === "claude", `HTTP 200 · ${d.proveedor} · director ${d.director} · artista ${d.artista}`);
    ver(d.calentado?.artista?.cacheEscritos === 1400, `artista escribió caché: ${JSON.stringify(d.calentado?.artista)}`);
    ver(Boolean(artista) && !artista.stream && artista.speed === "fast" && artista.output_config?.effort === "low" && artista.thinking?.type === "adaptive", "mismo modelo, effort, thinking y speed que el pedido real; sin stream");
    ver(Boolean(director), "el director queda con el esquema compilado");
  });

  await caso("5. Artista: 429 del modo rápido → sigue en velocidad normal", { limiteRapido: true }, async () => {
    const res = await json("/api/artista", entradaArtista);
    const { texto } = await leerStream(res);
    ver(res.status === 200 && texto.includes("LG.titulo"), "responde igual");
    ver(pedidos.length === 2 && pedidos[0].cuerpo.speed === "fast" && !pedidos[1].cuerpo.speed, `2 pedidos: rápido y normal (${pedidos.length})`);
    ver(res.headers.get("x-rapido") === "0", "X-Rapido: 0");
  });

  await caso("6. Artista: 400 por speed/fallbacks → pedido liso", { rechazaExtras: true }, async () => {
    const res = await json("/api/artista", { ...entradaArtista, errorAnterior: "x is not defined", codigoAnterior: CODIGO });
    const { texto } = await leerStream(res);
    const ultimo = pedidos.at(-1)?.cuerpo ?? {};
    ver(res.status === 200 && texto.includes("LG.titulo"), "responde igual");
    ver(!ultimo.speed && !ultimo.fallbacks, "último pedido sin speed ni fallbacks");
    ver(ultimo.output_config?.effort === "medium", "el reintento con error piensa un poco más (effort medium)");
    ver(ultimo.messages?.[0]?.content?.includes("x is not defined"), "el error anterior va en el mensaje");
  });

  await caso("7. Artista: rechazo a mitad del stream → el stream falla (el cliente reintenta)", { rechazo: true }, async () => {
    const res = await json("/api/artista", entradaArtista);
    const { texto, fallo } = await leerStream(res);
    ver(Boolean(fallo) && !texto.includes("<!--lg:m"), `stream cortado con error (${fallo?.message ?? "sin error"})`);
  });

  await caso("8. Director: 400 por el esquema → JSON por prompt, envuelto en ```", { rechazaFormato: true, textoDirector: "Acá va:\n```json\n" + JSON.stringify(LECTURA) + "\n```" }, async () => {
    const res = await json("/api/decidir", entradaDirector);
    const d = await res.json();
    ver(res.status === 200 && d.lectura?.titulo === LECTURA.titulo, `lectura válida igual (${res.status})`);
    ver(pedidos.length === 2 && !pedidos[1].cuerpo.output_config?.format && pedidos[1].cuerpo.messages[0].content.includes('"required"'), "segundo pedido sin format y con el esquema en el mensaje");
  });

  await caso("9. Clave inválida (sin OpenAI de respaldo) → error HTTP, no stream roto", { sinClave: true }, async () => {
    const a = await json("/api/artista", entradaArtista);
    const d = await json("/api/decidir", entradaDirector);
    ver(a.status === 502 && /401|api-key/.test((await a.json()).error), `artista 502 con el motivo (${a.status})`);
    ver(d.status === 502, `director 502 (${d.status})`);
  });

  await caso("10. Entrada inválida → 400", {}, async () => {
    const res = await json("/api/artista", { titulo: "" });
    ver(res.status === 400 && pedidos.length === 0, "400 sin llamar a la IA");
  });
} catch (e) {
  fallas++;
  console.error(`\n✗ ${e.message}`);
} finally {
  cerrar();
}

console.log(fallas ? `\n${fallas} verificación(es) fallaron.` : "\nTodo bien: las rutas hablan con la Messages API como se espera.");
process.exit(fallas ? 1 : 0);
