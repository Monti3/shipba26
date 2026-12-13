import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { simularSupabase } from "./apoyo";

/**
 * Laboratorio Motor V2 (/vivo?motor=v2&ensayo=1) de punta a punta con los bordes externos simulados:
 * reproductor de YouTube (un iframe falso en el mismo origen oficial que habla su protocolo de
 * postMessage), getDisplayMedia, reconocimiento de voz y /api/decidir. El renderer, los stores,
 * el director y el canal son los reales.
 */
const VIDEO = "HX1Sxg4avKI";

/** Reproductor falso: responde «listening», play, pausa, seekTo; publica tiempo y estado. */
const REPRODUCTOR = `<!doctype html><html><body style="margin:0;background:#111;color:#888;font:12px monospace">
<div id="t">reproductor falso</div>
<script>
const q = new URLSearchParams(location.search);
let t = Number(q.get("start") || 0), fin = q.get("end") ? Number(q.get("end")) : null;
let estado = 5, corriendo = false, ultimo = performance.now();
window.__bloquear = false;
const ahora = () => { if (corriendo) t += (performance.now() - ultimo) / 1000; ultimo = performance.now(); return t; };
const mandar = (o) => parent.postMessage(JSON.stringify(o), "*");
const fijar = (e) => { ahora(); estado = e; corriendo = e === 1; mandar({ event: "onStateChange", info: e }); };
window.__saltar = (s) => { ahora(); t = s; mandar({ event: "infoDelivery", info: { currentTime: t, playerState: estado } }); };
window.__fijar = fijar;
addEventListener("message", (e) => {
  let d; try { d = JSON.parse(e.data); } catch { return; }
  if (d.event === "listening") { mandar({ event: "onReady", info: null }); mandar({ event: "initialDelivery", info: { currentTime: ahora(), playerState: estado } }); }
  if (d.event !== "command") return;
  if (d.func === "playVideo") { if (window.__bloquear) return mandar({ event: "onAutoplayBlocked" }); fijar(1); }
  if (d.func === "pauseVideo") fijar(2);
  if (d.func === "seekTo") { ahora(); t = d.args[0]; }
});
setInterval(() => {
  document.getElementById("t").textContent = "t=" + ahora().toFixed(1);
  mandar({ event: "infoDelivery", info: { currentTime: ahora(), playerState: estado } });
  if (fin !== null && t >= fin && corriendo) fijar(0);
}, 200);
</script></body></html>`;

/** getDisplayMedia, getUserMedia y reconocimiento de voz de mentira, con registro de lo pedido. */
async function simularNavegador(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const reg = { pantallas: 0, rechazos: 0, camaras: 0, pistas: [] as MediaStreamTrack[], pistaSR: null as unknown };
    w.__reg = reg;
    w.__rechazarProxima = true;
    const md = navigator.mediaDevices;
    md.getUserMedia = async () => {
      reg.camaras++;
      throw new DOMException("no en el ensayo", "NotAllowedError");
    };
    md.getDisplayMedia = async () => {
      reg.pantallas++;
      if (w.__rechazarProxima) {
        w.__rechazarProxima = false;
        reg.rechazos++;
        throw new DOMException("Permission denied", "NotAllowedError");
      }
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gan = ctx.createGain();
      gan.gain.value = 0.4;
      const destino = ctx.createMediaStreamDestination();
      osc.connect(gan).connect(destino);
      osc.start();
      const lienzo = document.createElement("canvas");
      const video = lienzo.captureStream(1).getVideoTracks()[0];
      const audio = destino.stream.getAudioTracks()[0];
      reg.pistas.push(audio, video);
      return new MediaStream([video, audio]);
    };
    type Resultado = { transcript: string }[] & { isFinal: boolean };
    const resultados: Resultado[] = [];
    class RecFalso {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: Resultado[] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start(pista?: MediaStreamTrack) {
        reg.pistaSR = pista ?? null;
        w.__rec = this;
      }
      stop() {
        w.__recDetenido = true;
        this.onend?.();
      }
    }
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
const dictar = (page: Page, texto: string, final = true) =>
  page.evaluate(([t, f]) => (window as unknown as { __dictar: (t: string, f: boolean) => void }).__dictar(t as string, f as boolean), [texto, final] as const);
const reg = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as { __reg: { pantallas: number; rechazos: number; camaras: number; pistas: MediaStreamTrack[]; pistaSR: unknown } }).__reg;
    return {
      pantallas: r.pantallas,
      rechazos: r.rechazos,
      camaras: r.camaras,
      vivas: r.pistas.filter((p) => p.readyState === "live").length,
      pistaSR: r.pistaSR instanceof MediaStreamTrack ? r.pistaSR.kind : r.pistaSR,
    };
  });

type Pedido = { nuevo: string; escena?: { rev: number }; motor?: string; lienzo: Record<string, unknown> };

/** Director simulado y determinista, en el borde HTTP. Solo mira LO NUEVO, como el modelo. */
function directorSimulado(texto: string, escena: boolean) {
  const t = texto.toLowerCase();
  const base = { tema: "Mecánica", tipo: "mecanismo", titulo: "Biela y pistón", idea: texto, puntos: [], dato: null, visual_rico: true, visual_idea: texto, confianza: 0.9 };
  const visual = (accion: string, evidencia: string, valor: number | null = null) => (escena ? { accion, evidencia, valor, certeza: 0.95, mapa: null } : undefined);
  if (t.includes("disco mueve la biela")) return { ...base, accion: "nueva", visual: visual("mecanismo", "el disco mueve la biela"), cambio: null };
  if (t.includes("invertí el giro")) return { ...base, accion: "ampliar", visual: visual("invertir", "invertí el giro"), cambio: null };
  if (t.includes("sigue girando")) return { ...base, accion: "nueva", titulo: "Más biela", visual: null, cambio: "pagina" };
  if (t.includes("no la cierres")) return { ...base, accion: "seguir", visual: null, cambio: null };
  return { ...base, accion: "seguir", visual: null, cambio: null };
}

async function prepararRed(page: Page) {
  const pedidos: Pedido[] = [];
  const calentados: string[] = [];
  let artistas = 0;
  await page.route(/youtube-nocookie\.com\/embed\//, (r) => r.fulfill({ contentType: "text/html", body: REPRODUCTOR }));
  await page.route(/(youtube\.com|ytimg\.com|googlevideo\.com)/, (r) => r.abort());
  await page.route("**/api/proveedores", (r) =>
    r.fulfill({ json: { gpt: { disponible: false, director: "x", artista: "x" }, claude: { disponible: true, director: "simulado-e2e", artista: "simulado-e2e" }, voz: { servidor: false } } }),
  );
  await page.route("**/api/calentar**", (r) => {
    calentados.push(new URL(r.request().url()).search);
    return r.fulfill({ json: { proveedor: null } });
  });
  await page.route("**/api/artista", (r) => {
    artistas++;
    return r.abort();
  });
  await page.route("**/api/decidir", async (r) => {
    const p = r.request().postDataJSON() as Pedido;
    pedidos.push(p);
    await r.fulfill({ json: { lectura: directorSimulado(p.nuevo, Boolean(p.escena)), proveedor: "simulado-e2e", modelo: "determinista", ms: 5 } });
  });
  const supa = await simularSupabase(page);
  return { pedidos, calentados, artistas: () => artistas, supa };
}

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

test("ensayo V2: YouTube por audio de pestaña, rechazo y segunda sesión, escena, pausa, salto y fin", async ({ page }) => {
  test.setTimeout(150_000);
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await simularNavegador(page);
  const red = await prepararRed(page);

  await page.goto("/vivo?motor=v2&ensayo=1");
  await expect(page.getByRole("heading", { name: /Motor V2/ })).toBeVisible();
  await expect(page.getByText("Ensayo", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver al estudio" })).toHaveAttribute("href", "/vivo");
  await expect(page.getByRole("button", { name: "Comparar con V1" })).toBeVisible();
  // Sin cámara, micrófono ni transmisión al abrir.
  await expect(page.getByRole("button", { name: "Salir en vivo" })).toHaveCount(0);
  expect((await reg(page)).camaras).toBe(0);

  await page.getByLabel("Link de la charla en YouTube").first().fill(`https://youtu.be/${VIDEO}?t=72`);
  await page.getByLabel("Fin (mm:ss, opcional)").first().fill("04:52");
  await expect(page.getByTestId("rango-youtube").first()).toHaveText(`${VIDEO} · 01:12 → 04:52`);
  const marco = page.getByTestId("reproductor-youtube");
  await expect(marco).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/HX1Sxg4avKI\?.*start=72.*end=292/);

  // 1) Permiso rechazado: lo dice y deja reintentar.
  await page.getByRole("button", { name: "Escuchar esta pestaña" }).click();
  await expect(page.getByTestId("aviso-fuente")).toContainText("No se compartió la pestaña");
  // 2) Segunda sesión exitosa: la pista de la pestaña va al reconocimiento (no el micrófono).
  await page.getByRole("button", { name: "Escuchar esta pestaña" }).click();
  await expect(page.getByTestId("estado-fuente")).toHaveText("youtube · escuchando");
  const r1 = await reg(page);
  expect(r1).toMatchObject({ pantallas: 2, rechazos: 1, camaras: 0, pistaSR: "audio" });
  await expect(page.getByTestId("senal")).not.toHaveText("—");

  // Una frase del adaptador de Mateo modifica un objeto de Codex (mundo 3D/2D real).
  await dictar(page, "El disco mueve la biela y el pistón.");
  const escena = page.getByTestId("escena-viva");
  await expect(escena).toHaveAttribute("data-plano", "mecanismo", { timeout: 15_000 });
  await expect(page.getByTestId("escena-visible")).toContainText("mecanismo");
  expect(red.pedidos[0]).toMatchObject({ motor: "v2" });
  expect(red.pedidos[0].escena).toBeTruthy();
  expect(red.pedidos[0].lienzo).toHaveProperty("indicaciones");
  expect(red.calentados).toContain("?motor=v2");

  // Paginar no cierra la idea ni el mundo; «no la cierres» no cambia nada.
  const rev = await escena.getAttribute("data-rev");
  await dictar(page, "Y sigue girando así, mirá cómo empuja.");
  await expect(page.getByTestId("paginas")).toHaveText("1", { timeout: 10_000 });
  await expect(escena).toHaveAttribute("data-rev", rev!);
  await dictar(page, "No la cierres todavía.");
  await expect.poll(() => red.pedidos.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
  await expect(escena).toHaveAttribute("data-rev", rev!);

  // Pausa desde el reproductor: no consume; la frase no se pierde y entra al reanudar.
  const frame = page.frameLocator('[data-testid="reproductor-youtube"]');
  await frame.locator("body").evaluate(() => (window as unknown as { __fijar: (e: number) => void }).__fijar(2));
  await expect(page.getByTestId("estado-fuente")).toHaveText("youtube · pausada");
  const antes = red.pedidos.length;
  await dictar(page, "Ahora invertí el giro.");
  await page.waitForTimeout(2500);
  expect(red.pedidos.length).toBe(antes);
  await page.getByRole("button", { name: "Reanudar" }).click();
  await expect(page.getByTestId("estado-fuente")).toHaveText("youtube · escuchando");
  await expect.poll(() => red.pedidos.at(-1)?.nuevo ?? "", { timeout: 10_000 }).toContain("invertí el giro");
  await expect(escena).toHaveAttribute("data-plano", "mecanismo");

  // Salto: se invalida lo anterior y se reinicia explícitamente desde el nuevo tiempo.
  await frame.locator("body").evaluate(() => (window as unknown as { __saltar: (s: number) => void }).__saltar(200));
  await expect(page.getByTestId("aviso-ensayo")).toContainText("Reiniciado desde 02:08");

  // Dejar de compartir con el botón nativo: drena, para todo y queda listo para repetir.
  await page.evaluate(() => {
    const r = (window as unknown as { __reg: { pistas: MediaStreamTrack[] } }).__reg;
    const audio = r.pistas.filter((p) => p.kind === "audio").at(-1)!;
    audio.stop();
    audio.dispatchEvent(new Event("ended"));
  });
  await expect(page.getByTestId("estado-fuente")).toHaveText("youtube · terminada", { timeout: 15_000 });
  expect((await reg(page)).vivas).toBe(0);
  await expect(page.getByRole("button", { name: /Descargar lo escuchado/ })).toBeEnabled();

  // Cero anuncios, salas o subidas en el ensayo; nunca el artista con una receta local.
  expect(red.supa.enviados).toHaveLength(0);
  expect(red.supa.subidas).toHaveLength(0);
  expect(red.artistas()).toBe(0);

  // Diagnóstico discreto con mediciones reales de esta corrida.
  await page.getByRole("button", { name: "Diagnóstico" }).click();
  await expect(page.getByTestId("tabla-diagnostico")).toContainText("final → 1.er cambio");

  // Volver al estudio: V1 sin pistas activas ni YouTube.
  await page.getByRole("link", { name: "Volver al estudio" }).click();
  await expect(page.getByRole("button", { name: "Permitir cámara y micrófono" }).or(page.getByRole("button", { name: "Salir en vivo" })).first()).toBeVisible();
  await expect(page.getByText("Motor V2")).toHaveCount(0);
  await expect(page.getByLabel("Link de la charla en YouTube")).toHaveCount(0);
  expect(errores).toEqual([]);
});

test("ensayo V2: replay LG-26, comparación A/B secuencial y exportación sin texto", async ({ page }) => {
  test.setTimeout(150_000);
  await simularNavegador(page);
  const red = await prepararRed(page);
  // «Una corrida real consume IA»: el test acepta el aviso (el proveedor es simulado en el borde).
  const avisos: string[] = [];
  page.on("dialog", (d) => {
    avisos.push(d.message());
    void d.accept();
  });
  await page.goto("/vivo?motor=v2&ensayo=1");
  await page.getByRole("button", { name: /Herramientas/ }).click();
  await page.getByRole("radio", { name: "JSON" }).click();
  const json = {
    segmentos: [
      { id: "a", sessionId: "f", startMs: 0, endMs: 1500, text: "El disco mueve la biela y el pistón.", final: true },
      { id: "b", sessionId: "f", startMs: 1600, endMs: 3000, text: "Ahora invertí el giro.", final: true },
    ],
  };
  await page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: "replay.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(json)) });
  await page.getByRole("button", { name: "Reproducir" }).first().click();
  await expect(page.getByTestId("escena-viva")).toHaveAttribute("data-plano", "mecanismo", { timeout: 15_000 });
  await expect(page.getByTestId("estado-fuente")).toHaveText("replay · terminada", { timeout: 20_000 });

  // A/B: el mismo registro, primero V1 y después V2, nunca a la vez.
  const n = red.pedidos.length;
  await page.getByRole("button", { name: "Comparar con V1" }).click();
  await page.getByRole("button", { name: "Diagnóstico" }).click();
  await expect(page.getByTestId("estado-comparacion")).toContainText("lista", { timeout: 60_000 });
  expect(avisos[0]).toContain("Una corrida real consume IA");
  const ab = red.pedidos.slice(n);
  const v1 = ab.filter((p) => !p.escena);
  const v2 = ab.filter((p) => p.escena);
  expect(v1.length).toBeGreaterThan(0);
  expect(v2.length).toBeGreaterThan(0);
  // V1 = pedido original: sin foto, sin motor, sin indicaciones de Mateo. Todos los V1 antes que los V2.
  for (const p of v1) {
    expect(p.motor).toBeUndefined();
    expect(p.lienzo).not.toHaveProperty("indicaciones");
  }
  expect(ab.findIndex((p) => p.escena)).toBe(v1.length);
  await expect(page.getByTestId("tabla-diagnostico")).toContainText("A · V1");
  await expect(page.getByTestId("tabla-diagnostico")).toContainText("B · V2");

  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const archivo = await (await descarga).path();
  const datos = JSON.parse(readFileSync(archivo, "utf8"));
  expect(datos.formato).toBe("lg-diagnostico-ensayo");
  expect(JSON.stringify(datos)).not.toContain("biela");
  expect(datos.resumenes.map((r: { corrida: string }) => r.corrida)).toEqual(["A", "B"]);
});

test("/vivo sin flag: V1 intacto (sin capacidad visual, sin YouTube, calentamiento de siempre)", async ({ page }) => {
  await simularNavegador(page);
  const red = await prepararRed(page);
  await page.goto("/vivo");
  await expect(page.getByText("Motor V2")).toHaveCount(0);
  await expect(page.getByLabel("Link de la charla en YouTube")).toHaveCount(0);
  await expect.poll(() => red.calentados.length).toBeGreaterThan(0);
  expect(red.calentados.every((q) => q === "")).toBe(true);
  // El modo experimental no se persiste.
  expect(await page.evaluate(() => localStorage.getItem("lg-modo"))).not.toBe("v2");
});
