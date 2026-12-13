import type { BrowserContext, Page, WebSocketRoute } from "@playwright/test";

/**
 * Reconocimiento de voz de mentira. El test «habla» con `window.__dictar(texto)`:
 * cada llamada llega a la app como una frase final, igual que haría Chrome.
 */
export async function simularVoz(page: Page) {
  await page.addInitScript(() => {
    type Resultado = { transcript: string }[] & { isFinal: boolean };
    const resultados: Resultado[] = [];
    class RecFalso {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: Resultado[] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { __rec: RecFalso }).__rec = this;
      }
      stop() {
        this.onend?.();
      }
    }
    const w = window as unknown as Record<string, unknown>;
    w.SpeechRecognition = RecFalso;
    w.webkitSpeechRecognition = RecFalso;
    w.__dictar = (texto: string, final = true) => {
      const rec = w.__rec as RecFalso | undefined;
      if (!rec?.onresult) throw new Error("El reconocimiento todavía no arrancó");
      const r = Object.assign([{ transcript: texto }], { isFinal: final }) as Resultado;
      resultados.push(r);
      rec.onresult({ resultIndex: resultados.length - 1, results: resultados });
    };
  });
}

/**
 * Lo que el estudio emitió al público por el enlace v2 (evento `lg`), ya sin el sobre de broadcast.
 * Cada mensaje tiene `k`: foto, estado, slide, tablero, rica, reel, visual, codigo, sub, latido…
 */
export type MensajeLg = { k: string; orden?: string[]; estado?: unknown; reel?: unknown; visual?: { plano?: string; rev?: number } | null; [x: string]: unknown };
export const delEstudio = (enviados: { evento: string; payload: unknown }[], k?: string): MensajeLg[] =>
  enviados.filter((e) => e.evento === "lg").map((e) => e.payload as MensajeLg).filter((m) => !k || m.k === k);

export const dictar = (page: Page, texto: string) =>
  page.evaluate((t) => (window as unknown as { __dictar: (t: string) => void }).__dictar(t), texto);

/**
 * Broadcast binario de realtime-js: 7 bytes de cabecera (tipo 3, largos de join_ref, ref, canal,
 * evento y metadatos, y la codificación del payload: 1 = JSON) y después los textos en ese orden.
 */
function decodificarBroadcast(datos: Buffer): { topic: string; evento: string; payload: unknown } | null {
  if (datos.length < 7 || datos[0] !== 3) return null;
  const [, largoJoin, largoRef, largoTopic, largoEvento, largoMeta, codificacion] = datos;
  let i = 7 + largoJoin + largoRef;
  const topic = datos.subarray(i, (i += largoTopic)).toString("utf8");
  const evento = datos.subarray(i, (i += largoEvento)).toString("utf8");
  const resto = datos.subarray(i + largoMeta);
  let payload: unknown = null;
  if (codificacion === 1) {
    try {
      payload = JSON.parse(resto.toString("utf8"));
    } catch {}
  }
  return { topic, evento, payload };
}

/**
 * Supabase de mentira: nada sale a internet. El WebSocket de Realtime contesta el protocolo
 * Phoenix lo justo (unirse, latido) y, si se pasa `alBroadcast`, permite responder mensajes.
 * Devuelve lo que la página intentó mandar, para poder afirmar sobre eso.
 */
export async function simularSupabase(
  page: Page,
  alBroadcast?: (evento: string, canal: string) => { event: string; payload: unknown } | null,
) {
  const enviados: { canal: string; evento: string; payload: unknown }[] = [];
  const subidas: string[] = [];

  await page.route(/supabase\.co\//, async (ruta) => {
    const url = ruta.request().url();
    if (url.includes("/storage/v1/object/")) {
      subidas.push(url);
      return ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "clips/e2e", Id: "e2e" }) });
    }
    return ruta.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.routeWebSocket(/supabase\.co\/realtime/, (ws: WebSocketRoute) => {
    let unionRef: string | null = null;
    /** Mensaje del «servidor» a la página, en el formato de Phoenix v2: [join_ref, ref, canal, evento, payload]. */
    const mandar = (topic: string, event: string, payload: unknown, ref: string | null = null) =>
      ws.send(JSON.stringify([unionRef, ref, topic, event, payload]));
    const alBroadcastDePagina = (topic: string, evento: string, payload: unknown) => {
      const canal = topic.replace(/^realtime:/, "");
      enviados.push({ canal, evento, payload });
      const respuesta = alBroadcast?.(evento, canal);
      if (respuesta) mandar(topic, "broadcast", { type: "broadcast", event: respuesta.event, payload: respuesta.payload });
    };

    ws.onMessage((crudo) => {
      // Los broadcast del cliente viajan en binario (realtime-js, protocolo 2.0.0).
      if (typeof crudo !== "string") {
        const m = decodificarBroadcast(crudo);
        if (m) alBroadcastDePagina(m.topic, m.evento, m.payload);
        return;
      }
      let dato: unknown;
      try {
        dato = JSON.parse(crudo);
      } catch {
        return;
      }
      if (!Array.isArray(dato)) return;
      const [joinRef, ref, topic, event, payload] = dato as [string | null, string | null, string, string, unknown];
      if (event === "phx_join") {
        unionRef = joinRef;
        return mandar(topic, "phx_reply", { status: "ok", response: { postgres_changes: [] } }, ref);
      }
      if (event === "heartbeat" || event === "phx_leave" || event === "access_token") {
        return mandar(topic, "phx_reply", { status: "ok", response: {} }, ref);
      }
      if (event === "broadcast") {
        const p = payload as { event: string; payload: unknown };
        alBroadcastDePagina(topic, p.event, p.payload);
      }
    });
  });

  return { enviados, subidas };
}

/** Errores de JavaScript de la página: un test de humo no debería dejar ninguno. */
export function juntarErrores(page: Page) {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  return errores;
}

/* ------------------------------------------------------------------ */
/* Sala compartida: un Supabase Realtime de mentira entre varias páginas */
/* ------------------------------------------------------------------ */

export type MensajeDeSala = { de: string; canal: string; evento: string; payload: unknown; bytes: number; t: number };

/**
 * Realtime de mentira COMPARTIDO: lo que una página emite por broadcast les llega a las demás
 * páginas del mismo canal (nunca a sí misma), con un retardo de red configurable. Sirve para
 * probar estudio + celulares sin salir a internet, cortar la red de uno y perder mensajes a propósito.
 */
export function crearSala(opciones: { retardoMs?: number } = {}) {
  const retardo = opciones.retardoMs ?? 40;
  type Enchufe = { ws: WebSocketRoute; topics: Map<string, string | null> };
  const paginas = new Map<string, { enchufes: Set<Enchufe>; cortada: boolean; perder: ((m: MensajeDeSala) => boolean)[] }>();
  const mensajes: MensajeDeSala[] = [];

  const repartir = (de: string, topic: string, evento: string, payload: unknown) => {
    const canal = topic.replace(/^realtime:/, "");
    const m: MensajeDeSala = { de, canal, evento, payload, bytes: JSON.stringify(payload ?? null).length, t: Date.now() };
    mensajes.push(m);
    for (const [nombre, p] of paginas) {
      if (nombre === de || p.cortada) continue;
      const i = p.perder.findIndex((f) => f(m));
      if (i >= 0) {
        p.perder.splice(i, 1);
        continue;
      }
      for (const e of p.enchufes) {
        if (!e.topics.has(topic)) continue;
        const joinRef = e.topics.get(topic) ?? null;
        setTimeout(() => {
          if (p.cortada || !p.enchufes.has(e)) return;
          try {
            e.ws.send(JSON.stringify([joinRef, null, topic, "broadcast", { type: "broadcast", event: evento, payload }]));
          } catch {}
        }, retardo);
      }
    }
  };

  return {
    mensajes,
    /** Mensajes que emitió una página (por nombre) con cierto evento. */
    de: (nombre: string, evento?: string) => mensajes.filter((m) => m.de === nombre && (!evento || m.evento === evento)),
    async conectar(page: Page, nombre: string) {
      const p = { enchufes: new Set<Enchufe>(), cortada: false, perder: [] as ((m: MensajeDeSala) => boolean)[] };
      paginas.set(nombre, p);
      await page.route(/supabase\.co\//, (ruta) =>
        ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "clips/e2e", Id: "e2e" }) }),
      );
      await page.routeWebSocket(/supabase\.co\/realtime/, (ws: WebSocketRoute) => {
        if (p.cortada) {
          void ws.close({ code: 1006, reason: "sin red" });
          return;
        }
        const e: Enchufe = { ws, topics: new Map() };
        p.enchufes.add(e);
        ws.onClose(() => void p.enchufes.delete(e));
        ws.onMessage((crudo) => {
          if (p.cortada) return;
          if (typeof crudo !== "string") {
            const m = decodificarBroadcast(crudo);
            if (m) repartir(nombre, m.topic, m.evento, m.payload);
            return;
          }
          let dato: unknown;
          try {
            dato = JSON.parse(crudo);
          } catch {
            return;
          }
          if (!Array.isArray(dato)) return;
          const [joinRef, ref, topic, event, payload] = dato as [string | null, string | null, string, string, unknown];
          const responder = (r: unknown) => ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", r]));
          if (event === "phx_join") {
            e.topics.set(topic, joinRef);
            return responder({ status: "ok", response: { postgres_changes: [] } });
          }
          if (event === "phx_leave") {
            e.topics.delete(topic);
            return responder({ status: "ok", response: {} });
          }
          if (event === "heartbeat" || event === "access_token") return responder({ status: "ok", response: {} });
          if (event === "broadcast") {
            const b = payload as { event: string; payload: unknown };
            repartir(nombre, topic, b.event, b.payload);
          }
        });
      });
    },
    /** Corta la red de una página: se cierran sus sockets y los nuevos intentos fallan. */
    async cortar(nombre: string) {
      const p = paginas.get(nombre);
      if (!p) return;
      p.cortada = true;
      for (const e of [...p.enchufes]) await e.ws.close({ code: 1006, reason: "sin red" }).catch(() => {});
      p.enchufes.clear();
    },
    restablecer(nombre: string) {
      const p = paginas.get(nombre);
      if (p) p.cortada = false;
    },
    /** El próximo mensaje hacia `nombre` que cumpla el filtro se pierde en el camino. */
    perder(nombre: string, filtro: (m: MensajeDeSala) => boolean) {
      paginas.get(nombre)?.perder.push(filtro);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Artista de mentira con streaming                                    */
/* ------------------------------------------------------------------ */

/** Slide interactiva de prueba: muchas sentencias, así el dibujo progresivo tiene qué mostrar. */
export const RICA_LENTA = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Un puente para la sangre', 'Otra arteria saltea el tramo tapado.');
const s = document.getElementById('slide');
const caja = document.createElement('div');
caja.style.cssText = 'position:absolute;right:72px;top:96px;width:600px;display:grid;gap:14px';
s.append(caja);
const fila = (texto, color, ancho) => { const b = document.createElement('div'); b.textContent = texto; b.style.cssText = 'height:44px;border-radius:22px;padding:0 20px;display:flex;align-items:center;font-size:20px;color:#05060a;background:' + color + ';width:' + ancho + '%'; caja.append(b); return b; };
${Array.from({ length: 10 }, (_, i) => `fila('Paso ${i + 1} del puente', ${i % 2 ? "'var(--acento)'" : "'var(--acento2)'"}, ${40 + i * 6});`).join("\n")}
LG.nota('El flujo vuelve a pasar.');
</script>`;

/** El artista de mentira: entrega el código de a poco, como el streaming real. */
export async function artistaLento(page: Page, codigo: string, duracionMs: number) {
  await page.addInitScript(
    ({ codigo, duracionMs }) => {
      const original = window.fetch.bind(window);
      window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
        if (!url.includes("/api/artista")) return original(entrada, init);
        const pasos = 40;
        let i = 0;
        const cuerpo = new ReadableStream<Uint8Array>({
          start(c) {
            const id = setInterval(() => {
              i++;
              const a = Math.round((codigo.length * (i - 1)) / pasos);
              const b = Math.round((codigo.length * i) / pasos);
              c.enqueue(new TextEncoder().encode(codigo.slice(a, b)));
              if (i >= pasos) {
                clearInterval(id);
                c.close();
              }
            }, duracionMs / pasos);
          },
        });
        return Promise.resolve(new Response(cuerpo, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } }));
      };
    },
    { codigo, duracionMs },
  );
}


/**
 * Red de Supabase Realtime de mentira para varios contextos a la vez (PC + celulares): lo que
 * un navegador emite por broadcast le llega a los demás que están en el mismo canal, como en
 * el servicio real. Nada sale a internet. Devuelve el tráfico para poder afirmar sobre él.
 */
export function redSupabase() {
  type Miembro = { ws: WebSocketRoute; joinRef: string | null };
  const canales = new Map<string, Set<Miembro>>();
  const trafico: { canal: string; evento: string; payload: unknown }[] = [];

  const conectar = async (contexto: BrowserContext) => {
    await contexto.route(/supabase\.co\//, (ruta) => ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "clips/e2e", Id: "e2e" }) }));
    await contexto.routeWebSocket(/supabase\.co\/realtime/, (ws) => {
      const mios = new Map<string, Miembro>();
      const repartir = (topic: string, evento: string, payload: unknown) => {
        trafico.push({ canal: topic.replace(/^realtime:/, ""), evento, payload });
        for (const m of canales.get(topic) ?? []) {
          if (m.ws !== ws) m.ws.send(JSON.stringify([m.joinRef, null, topic, "broadcast", { type: "broadcast", event: evento, payload }]));
        }
      };
      const salir = (topic: string) => {
        const yo = mios.get(topic);
        if (yo) canales.get(topic)?.delete(yo);
        mios.delete(topic);
      };
      ws.onClose(() => [...mios.keys()].forEach(salir));
      ws.onMessage((crudo) => {
        if (typeof crudo !== "string") {
          const m = decodificarBroadcast(crudo);
          if (m) repartir(m.topic, m.evento, m.payload);
          return;
        }
        let dato: unknown;
        try {
          dato = JSON.parse(crudo);
        } catch {
          return;
        }
        if (!Array.isArray(dato)) return;
        const [joinRef, ref, topic, event, payload] = dato as [string | null, string | null, string, string, unknown];
        const responder = (respuesta: unknown) => ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response: respuesta }]));
        if (event === "phx_join") {
          salir(topic);
          const yo = { ws, joinRef };
          mios.set(topic, yo);
          canales.set(topic, (canales.get(topic) ?? new Set()).add(yo));
          return responder({ postgres_changes: [] });
        }
        if (event === "phx_leave") {
          salir(topic);
          return responder({});
        }
        if (event === "heartbeat" || event === "access_token") return responder({});
        if (event === "broadcast") {
          const p = payload as { event: string; payload: unknown };
          repartir(topic, p.event, p.payload);
        }
      });
    });
  };

  return { conectar, trafico };
}
