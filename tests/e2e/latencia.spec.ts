import { devices, expect, test, type Page } from "@playwright/test";
import { artistaLento, crearSala, RICA_LENTA, simularVoz } from "./apoyo";

/**
 * Mide cuánto tarda en aparecer en el celular lo que pasa en el estudio (misma máquina, mismo reloj):
 * slide base, primer dibujo de la interactiva, interactiva lista y subtítulo parcial.
 * El canal es un Realtime de mentira con 40 ms por tramo; el artista «escribe» durante ~6 s.
 */
const TITULO = "Un puente para la sangre";
const LECTURA = {
  tema: "Bypass",
  tipo: "proceso",
  accion: "nueva",
  titulo: TITULO,
  idea: "Se usa otra arteria para saltear el tramo tapado.",
  puntos: ["Arteria tapada", "Puente", "Vuelve el flujo"],
  dato: null,
  visual_rico: true,
  visual_idea: "un puente sobre una arteria",
  confianza: 0.92,
};
/** Anota en cada página la primera vez que se ve cada cosa (reloj de pared, sondeo de 10 ms). */
async function instalarTestigo(page: Page, titulo: string) {
  await page.addInitScript((titulo) => {
    const visto: Record<string, number> = {};
    (window as unknown as { __visto: Record<string, number> }).__visto = visto;
    const marcar = (k: string) => (visto[k] ??= Date.now());
    // Primer mensaje de slide que llega por el socket (para separar red de dibujo).
    const WS = window.WebSocket;
    window.WebSocket = class extends WS {
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p);
        this.addEventListener("message", (e) => {
          if (typeof e.data === "string" && e.data.includes('"k":"slide"')) marcar("socketSlide");
        });
      }
    } as typeof WebSocket;
    const opaco = (el: Element) => Number(getComputedStyle(el).opacity) > 0.5;
    setInterval(() => {
      if (!document.body) return;
      if (!visto.base && (document.querySelector(`iframe[title="${titulo}"]`) || [...document.querySelectorAll("h1,h2,h3")].some((h) => h.textContent?.trim() === titulo))) marcar("base");
      const previa = document.querySelector(`iframe[title="${titulo} (dibujándose)"]`);
      if (previa && opaco(previa)) marcar("dibujo");
      const rica = document.querySelector(`iframe[title="${titulo} (interactiva)"]`);
      if (rica && opaco(rica)) marcar("rica");
      const texto = document.body.innerText;
      for (const m of texto.match(/marca\d+/g) ?? []) marcar(m);
    }, 10);
  }, titulo);
}
const visto = (page: Page) => page.evaluate(() => (window as unknown as { __visto: Record<string, number> }).__visto);

async function prepararEstudio(page: Page) {
  await simularVoz(page);
  await page.route("**/api/decidir", (ruta) => ruta.fulfill({ json: { lectura: LECTURA, modelo: "e2e", ms: 12 } }));
  await page.route("**/api/calentar", (ruta) => ruta.fulfill({ json: {} }));
  await page.goto("/vivo");
  const salir = page.getByRole("button", { name: /Salir en vivo/ });
  const permitir = page.getByRole("button", { name: "Permitir cámara y micrófono" });
  // Con el permiso ya dado la preparación pide la cámara sola; si no, hay que tocar el botón.
  await expect(salir.or(permitir).first()).toBeVisible();
  if (!(await salir.isVisible())) await permitir.click().catch(() => {});
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => /\/s\/([A-Z]{5})/.exec(document.body.innerText)?.[1] ?? "")).toMatch(/^[A-Z]{5}$/);
  const codigo = await page.evaluate(() => /\/s\/([A-Z]{5})/.exec(document.body.innerText)![1]);
  await salir.click();
  await expect(page.getByText(/En vivo/).first()).toBeVisible();
  return codigo;
}

test("latencia estudio → celular", async ({ browser }) => {
  test.setTimeout(120_000);
  const sala = crearSala({ retardoMs: 40 });
  const estudioCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera", "microphone"] });
  const estudio = await estudioCtx.newPage();
  await sala.conectar(estudio, "estudio");
  await artistaLento(estudio, RICA_LENTA, 6000);
  await instalarTestigo(estudio, TITULO);
  const codigo = await prepararEstudio(estudio);

  const celCtx = await browser.newContext({ ...devices["iPhone 13"], browserName: undefined, defaultBrowserType: undefined } as never);
  const cel = await celCtx.newPage();
  await sala.conectar(cel, "iphone");
  await instalarTestigo(cel, TITULO);
  await cel.goto(`/s/${codigo}`);
  await cel.waitForTimeout(3000);

  // Subtítulos parciales: 12 muestras.
  const sub: number[] = [];
  for (let i = 0; i < 12; i++) {
    const marca = `marca${i}`;
    const t0 = await estudio.evaluate((m) => {
      (window as unknown as { __dictar: (t: string, f: boolean) => void }).__dictar(`esto es una prueba ${m}`, false);
      return Date.now();
    }, marca);
    await expect.poll(async () => (await visto(cel))[marca] ?? 0, { timeout: 5000, intervals: [20] }).toBeGreaterThan(0);
    sub.push((await visto(cel))[marca] - t0);
    await estudio.waitForTimeout(230);
  }

  await estudio.waitForTimeout(3000);
  await estudio.evaluate(() => (window as unknown as { __dictar: (t: string) => void }).__dictar("Cuando una arteria del corazón se tapa, se le hace un puente con otra arteria."));
  await expect.poll(async () => (await visto(estudio)).rica ?? 0, { timeout: 40_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await visto(cel)).rica ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
  const e = await visto(estudio);
  const c = await visto(cel);
  const orden = [...sub].sort((a, b) => a - b);
  const resultado = {
    subtituloMs: { mediana: orden[Math.floor(orden.length / 2)], max: orden[orden.length - 1] },
    baseMs: c.base - e.base,
    primerDibujoMs: c.dibujo ? c.dibujo - e.dibujo : null,
    primerContenidoRicoMs: (c.dibujo ?? c.rica) - e.dibujo,
    ricaListaMs: c.rica - e.rica,
    mensajesEstudio: sala.de("estudio").length,
    bytesEstudio: sala.de("estudio").reduce((n, m) => n + m.bytes, 0),
    mayorMensaje: Math.max(...sala.de("estudio").map((m) => m.bytes)),
  };
  console.log("LATENCIA " + JSON.stringify(resultado));
  const enlace = await cel.evaluate(() => {
    const f = (window as unknown as { __lgEnlace?: () => { diag: { latencias: number[] }; reloj: unknown } }).__lgEnlace;
    return f ? { latencias: f().diag.latencias, reloj: f().reloj } : null;
  });
  if (enlace) console.log("ENLACE " + JSON.stringify(enlace));
  if (process.env.DETALLE) {
    const k = (m: { payload: unknown }) => (m.payload as { k?: string; estado?: string })?.k + ((m.payload as { estado?: unknown })?.estado && typeof (m.payload as { estado?: unknown }).estado === "string" ? ":" + (m.payload as { estado: string }).estado : "");
    const t0 = e.base;
    console.log("DETALLE", JSON.stringify({ estudio: { dibujo: e.dibujo - t0, rica: e.rica - t0 }, cel: { socketSlide: c.socketSlide - t0, base: c.base - t0, dibujo: c.dibujo - t0, rica: c.rica - t0 } }));
    console.log(sala.mensajes.filter((m) => m.t > t0 - 500 && k(m) !== "sub" ).map((m) => `${m.t - t0} ${m.de} ${m.evento} ${k(m)} ${m.bytes}`).join("\n"));
  }
  await cel.screenshot({ path: process.env.CAPTURA_LATENCIA ?? "test-results/latencia.png" });
});
