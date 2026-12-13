import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { artistaLento, crearSala, juntarErrores, RICA_LENTA, simularVoz } from "./apoyo";

/**
 * Un estudio (PC) y dos celulares (iPhone 13 y Pixel 7) sobre un Realtime de mentira compartido:
 * entrar temprano y tarde, escenario de alto fijo, navegar slides, slide nueva sin arrastrar,
 * cortar la red y reconectar, perder un mensaje y recuperarlo, latencia medida y cierre.
 * Las capturas van a $CAPTURAS (o test-results/publico).
 */
/** Una slide se queda al menos 9 s aunque cambie el tema (ver `src/lib/ritmo.ts`). */
const RITMO_MS = 9500;
const CAPTURAS = process.env.CAPTURAS ?? "test-results/publico";
const captura = (page: Page, nombre: string) => page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });

const IDEAS = [
  { clave: "puente", titulo: "Un puente para la sangre", idea: "Se usa otra arteria para saltear el tramo tapado.", puntos: ["Arteria tapada", "Puente", "Vuelve el flujo"], rico: true, frase: "Cuando una arteria del corazón se tapa, se le hace un puente con otra arteria." },
  { clave: "placa", titulo: "Por qué se tapa una arteria", idea: "La grasa se acumula en la pared y deja cada vez menos lugar.", puntos: ["Colesterol", "Placa", "Menos paso"], rico: false, frase: "La arteria se tapa porque la grasa forma una placa en la pared." },
  { clave: "injerto", titulo: "De dónde sale el injerto", idea: "Se toma una vena de la pierna o una arteria del pecho.", puntos: ["Vena safena", "Arteria mamaria"], rico: false, frase: "El injerto sale de una vena de la pierna o de una arteria del pecho." },
  { clave: "quirofano", titulo: "Cuatro horas de quirófano", idea: "El corazón se detiene y una máquina hace su trabajo.", puntos: ["Bomba", "Sutura", "Reinicio"], rico: false, frase: "En el quirófano el corazón se detiene y trabaja una máquina." },
  { clave: "alta", titulo: "Una semana y a casa", idea: "La recuperación completa lleva unos tres meses.", puntos: ["Terapia", "Caminar", "Control"], rico: false, frase: "Después de una semana el paciente recibe el alta." },
  { clave: "habitos", titulo: "El puente no cura la causa", idea: "Sin cambiar hábitos, el injerto también se tapa.", puntos: ["Comer mejor", "Moverse", "No fumar"], rico: false, frase: "Si no cambian los hábitos el nuevo conducto vuelve a fallar." },
];

async function simularCharla(page: Page) {
  await artistaLento(page, RICA_LENTA, 5000);
  const dadas = new Set<string>();
  await page.route("**/api/decidir", async (ruta) => {
    const ventana = String((ruta.request().postDataJSON() as { ventana?: string }).ventana ?? "");
    // La idea más reciente de la que se habló manda; la segunda vez que se lee, «seguir».
    const idea = [...IDEAS].reverse().find((i) => ventana.includes(i.frase)) ?? IDEAS[0];
    const nueva = !dadas.has(idea.clave);
    dadas.add(idea.clave);
    await ruta.fulfill({
      json: {
        lectura: { tema: idea.clave, tipo: "proceso", accion: nueva ? "nueva" : "seguir", titulo: idea.titulo, idea: idea.idea, puntos: idea.puntos, dato: null, visual_rico: idea.rico, visual_idea: idea.rico ? "un puente" : null, confianza: 0.92 },
        modelo: "e2e",
        ms: 12,
      },
    });
  });
}

async function estudioEnVivo(page: Page, simularIA = () => simularCharla(page)) {
  await simularVoz(page);
  await simularIA();
  await page.route("**/api/calentar", (ruta) => ruta.fulfill({ json: {} }));
  await page.goto("/vivo");
  const salir = page.getByRole("button", { name: /Salir en vivo/ });
  const permitir = page.getByRole("button", { name: "Permitir cámara y micrófono" });
  await expect(salir.or(permitir).first()).toBeVisible();
  if (!(await salir.isVisible())) await permitir.click().catch(() => {});
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => /\/s\/([A-Z]{5})/.exec(document.body.innerText)?.[1] ?? "")).toMatch(/^[A-Z]{5}$/);
  const codigo = await page.evaluate(() => /\/s\/([A-Z]{5})/.exec(document.body.innerText)![1]);
  await salir.click();
  await expect(page.getByText(/En vivo/).first()).toBeVisible();
  return codigo;
}

const dictar = (page: Page, texto: string, final = true) =>
  page.evaluate(([t, f]) => (window as unknown as { __dictar: (t: string, f: boolean) => void }).__dictar(t as string, f as boolean), [texto, final]);

type Enlace = { n: number; orden: string[]; reels: unknown[]; diag: { huecos: number; fotos: number; reconexiones: number; pedidos: number; latencias: number[] }; reloj: { rtt: number | null; desfase: number | null } };
const enlace = (page: Page) => page.evaluate(() => (window as unknown as { __lgEnlace: () => unknown }).__lgEnlace()) as Promise<Enlace>;
const contador = (page: Page) => page.locator("[data-contador]");
const senal = (page: Page) => page.locator("[data-senal]");
const altoEscenario = async (page: Page) => Math.round((await page.locator("[data-escenario]").boundingBox())!.height * 10) / 10;

async function celular(contexto: BrowserContext, sala: ReturnType<typeof crearSala>, nombre: string, codigo: string) {
  const page = await contexto.newPage();
  await sala.conectar(page, nombre);
  await page.goto(`/s/${codigo}`);
  return page;
}

test("estudio + iPhone 13 + Pixel 7: la charla en vivo desde el celular", async ({ browser }) => {
  test.setTimeout(240_000);
  const sala = crearSala({ retardoMs: 40 });
  const ctxEstudio = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera", "microphone"], locale: "es-AR" });
  const estudio = await ctxEstudio.newPage();
  await sala.conectar(estudio, "estudio");
  const codigo = await estudioEnVivo(estudio);

  const movil = (d: (typeof devices)[string]) => ({ viewport: d.viewport, userAgent: d.userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "es-AR" });
  const ctxIphone = await browser.newContext(movil(devices["iPhone 13"]));
  const ctxPixel = await browser.newContext(movil(devices["Pixel 7"]));

  /* ---------- 1. El iPhone entra temprano: en vivo, todavía sin slides ---------- */
  const iphone = await celular(ctxIphone, sala, "iphone", codigo);
  const erroresIphone = juntarErrores(iphone);
  await expect(iphone.locator("[data-vivo]")).toContainText(/En vivo · \d\d:\d\d/);
  await expect(senal(iphone)).toHaveAttribute("data-senal", "conectado");
  await expect(iphone.getByText("Escuchando la primera idea")).toBeVisible();
  const alto = await altoEscenario(iphone);
  expect(alto).toBeCloseTo((390 - 24) * (9 / 16), 0);
  await captura(iphone, "01-iphone-en-vivo-sin-slides");

  /* ---------- 2. Primera idea: base → interactiva, sin cambiar el alto ---------- */
  await estudio.waitForTimeout(4500);
  await dictar(estudio, "esto se está diciendo ahora", false);
  await expect(iphone.locator("[data-subtitulos]")).toContainText("esto se está diciendo ahora");
  await dictar(estudio, IDEAS[0].frase);
  const t1 = IDEAS[0].titulo;
  await expect(iphone.frameLocator(`iframe[title="${t1}"]`).getByText(t1)).toBeVisible({ timeout: 15_000 });
  await expect(contador(iphone)).toHaveText("1 / 1");
  expect(await altoEscenario(iphone)).toBe(alto);
  await captura(iphone, "02-iphone-slide-base");

  // La base sostiene la espera: la interactiva entra una sola vez, ya terminada.
  const rica = iphone.locator(`iframe[title="${t1} (interactiva)"]`);
  await expect.poll(() => rica.evaluate((el) => getComputedStyle(el).opacity).catch(() => "0"), { timeout: 30_000 }).toBe("1");
  await expect(iphone.frameLocator(`iframe[title="${t1} (interactiva)"]`).getByText("Paso 10 del puente")).toBeVisible();
  expect(await altoEscenario(iphone)).toBe(alto);
  await expect(iphone.getByText("Interactiva", { exact: true })).toBeVisible();
  await captura(iphone, "04-iphone-interactiva-lista");

  /* ---------- 3. Dos ideas más ---------- */
  for (const i of [1, 2]) {
    await estudio.waitForTimeout(RITMO_MS);
    await dictar(estudio, IDEAS[i].frase);
    await expect(contador(iphone)).toHaveText(`${i + 1} / ${i + 1}`, { timeout: 15_000 });
  }
  expect(await altoEscenario(iphone)).toBe(alto);

  /* ---------- 4. El Pixel entra TARDE: recibe la foto y pide el código que le falta ---------- */
  const pixel = await celular(ctxPixel, sala, "pixel", codigo);
  const erroresPixel = juntarErrores(pixel);
  await expect(contador(pixel)).toHaveText("3 / 3");
  await expect(pixel.frameLocator(`iframe[title="${IDEAS[2].titulo}"]`).getByText(IDEAS[2].titulo)).toBeVisible();
  await expect(pixel.locator("[data-subtitulos]")).toContainText("arteria del pecho");
  const alEntrar = await enlace(pixel);
  expect(alEntrar.diag.fotos).toBeGreaterThanOrEqual(1);
  expect(alEntrar.orden).toHaveLength(3);
  // La foto no trae código: el de la primera slide llega porque lo pidió (relleno de a una por segundo).
  expect(sala.de("estudio").filter((m) => (m.payload as { k: string }).k === "foto").every((m) => m.bytes < 4000)).toBe(true);
  await captura(pixel, "05-pixel-entra-tarde");
  await pixel.getByRole("tab", { name: "Slide 1" }).tap();
  await expect(contador(pixel)).toHaveText("1 / 3");
  await expect.poll(() => pixel.locator(`iframe[title="${t1} (interactiva)"]`).evaluate((el) => getComputedStyle(el).opacity).catch(() => "0"), { timeout: 15_000 }).toBe("1");
  expect((await enlace(pixel)).diag.pedidos).toBeGreaterThanOrEqual(1);
  await captura(pixel, "06-pixel-slide-anterior-con-interactiva");
  await pixel.getByRole("button", { name: /Volver al vivo/ }).tap();
  await expect(contador(pixel)).toHaveText("3 / 3");

  /* ---------- 5. Navegar en el iPhone: botones y deslizar ---------- */
  await iphone.getByRole("button", { name: "Slide anterior" }).tap();
  await expect(contador(iphone)).toHaveText("2 / 3");
  await expect(iphone.getByRole("button", { name: /Volver al vivo/ })).toBeVisible();
  // Deslizar hacia la derecha: la anterior.
  const caja = (await iphone.locator("[data-escenario]").boundingBox())!;
  await iphone.evaluate(
    ([x, y]) => {
      const el = document.querySelector("[data-escenario]")!;
      const e = (tipo: string, cx: number) => el.dispatchEvent(new PointerEvent(tipo, { bubbles: true, clientX: cx, clientY: y, pointerType: "touch" }));
      e("pointerdown", x);
      e("pointerup", x + 150);
    },
    [caja.x + 80, caja.y + caja.height / 2],
  );
  await expect(contador(iphone)).toHaveText("1 / 3");
  await expect(iphone.getByRole("button", { name: "Slide anterior" })).toBeDisabled();
  await captura(iphone, "07-iphone-navegando-atras");

  // Llega una slide nueva: avisa, pero no lo saca de la que está mirando.
  await estudio.waitForTimeout(RITMO_MS);
  await dictar(estudio, IDEAS[3].frase);
  await expect(contador(iphone)).toHaveText("1 / 4", { timeout: 15_000 });
  await expect(iphone.getByText(`Slide nueva: ${IDEAS[3].titulo}`)).toBeVisible();
  await expect(iphone.getByRole("button", { name: /Volver al vivo/ })).toContainText("+3");
  await expect(contador(pixel)).toHaveText("4 / 4");
  await captura(iphone, "08-iphone-slide-nueva-sin-arrastrar");
  await iphone.getByRole("button", { name: /Volver al vivo/ }).tap();
  await expect(contador(iphone)).toHaveText("4 / 4");
  await expect(iphone.getByRole("button", { name: /Volver al vivo/ })).toHaveCount(0);

  /* ---------- 6. Se corta la red del iPhone y vuelve ---------- */
  const antes = await enlace(iphone);
  await sala.cortar("iphone");
  await expect(senal(iphone)).toHaveAttribute("data-senal", "reconectando");
  await expect(iphone.getByText(/Reconectando… lo que ves puede estar atrasado/)).toBeVisible();
  await captura(iphone, "09-iphone-reconectando");
  await ctxIphone.setOffline(true);
  await expect(senal(iphone)).toHaveAttribute("data-senal", "sin-conexion");
  await captura(iphone, "10-iphone-sin-conexion");
  // Mientras tanto la charla sigue.
  await estudio.waitForTimeout(RITMO_MS);
  await dictar(estudio, IDEAS[4].frase);
  await expect(contador(pixel)).toHaveText("5 / 5", { timeout: 15_000 });
  await expect(contador(iphone)).toHaveText("4 / 4");
  sala.restablecer("iphone");
  await ctxIphone.setOffline(false);
  await expect(senal(iphone)).toHaveAttribute("data-senal", "conectado", { timeout: 15_000 });
  await expect(contador(iphone)).toHaveText("5 / 5");
  const despues = await enlace(iphone);
  expect(despues.diag.reconexiones).toBeGreaterThan(antes.diag.reconexiones);
  expect(despues.diag.fotos).toBeGreaterThan(antes.diag.fotos);
  await captura(iphone, "11-iphone-reconectado-al-dia");

  /* ---------- 7. Se pierde un mensaje hacia el Pixel: lo nota y pide la foto ---------- */
  const huecos = (await enlace(pixel)).diag.huecos;
  sala.perder("pixel", (m) => (m.payload as { k?: string })?.k === "slide");
  await estudio.waitForTimeout(RITMO_MS);
  await dictar(estudio, IDEAS[5].frase);
  await expect(contador(iphone)).toHaveText("6 / 6", { timeout: 15_000 });
  await expect(contador(pixel)).toHaveText("6 / 6", { timeout: 15_000 });
  expect((await enlace(pixel)).diag.huecos).toBeGreaterThan(huecos);

  /* ---------- 8. Volver de segundo plano: canal nuevo ---------- */
  const ocultar = (visible: boolean) =>
    pixel.evaluate((v) => {
      Object.defineProperty(document, "visibilityState", { value: v ? "visible" : "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, visible);
  const rec = (await enlace(pixel)).diag.reconexiones;
  await ocultar(false);
  await pixel.waitForTimeout(4500);
  await ocultar(true);
  await expect.poll(async () => (await enlace(pixel)).diag.reconexiones, { timeout: 10_000 }).toBeGreaterThan(rec);
  await expect(senal(pixel)).toHaveAttribute("data-senal", "conectado");

  /* ---------- 9. Latencia medida (diagnóstico discreto) ---------- */
  for (let i = 0; i < 10; i++) {
    await dictar(estudio, `seguimos hablando un poco más ${i}`, false);
    await estudio.waitForTimeout(260);
  }
  await senal(iphone).tap();
  const diag = iphone.locator("[data-diagnostico]");
  await expect(diag).toBeVisible();
  await expect(diag).toContainText(/Latencia · mediana\s*\d+ ms/);
  await captura(iphone, "12-iphone-diagnostico-latencia");
  for (const [nombre, page] of [["iphone", iphone], ["pixel", pixel]] as const) {
    const e = await enlace(page);
    const o = [...e.diag.latencias].sort((a, b) => a - b);
    console.log(`ENLACE ${nombre} ` + JSON.stringify({ medianaMs: o[Math.floor((o.length - 1) / 2)], p95Ms: o[Math.ceil(o.length * 0.95) - 1], muestras: o.length, rttMs: e.reloj.rtt, desfaseMs: e.reloj.desfase, ...e.diag, latencias: undefined }));
    expect(o[Math.floor((o.length - 1) / 2)]).toBeLessThan(400);
  }
  await iphone.getByRole("dialog").getByRole("button", { name: "Cerrar" }).last().tap();

  /* ---------- 10. Reels cortados en vivo, «Me perdí» y pantalla completa ---------- */
  // El estudio corta un reel al cerrar cada idea: llegan numerados, como todo lo demás.
  expect((await enlace(iphone)).reels.length).toBeGreaterThanOrEqual(1);
  await expect(iphone.getByRole("button", { name: /Reels, \d/ })).toBeVisible();
  await iphone.getByRole("button", { name: "Me perdí" }).tap();
  await expect(iphone.getByRole("dialog", { name: "Me perdí" })).toBeVisible();
  await expect(iphone.getByText("Ahora está diciendo")).toBeVisible();
  await captura(iphone, "13-iphone-me-perdi");
  await iphone.getByRole("dialog").getByRole("button", { name: /Volver al vivo/ }).tap();
  await pixel.getByRole("tab", { name: "Slide 1" }).tap();
  await pixel.getByRole("button", { name: "Ver la slide en grande" }).tap();
  await expect(pixel.getByRole("dialog", { name: /en grande/ })).toBeVisible();
  await pixel.waitForTimeout(600);
  await captura(pixel, "14-pixel-pantalla-completa");
  await pixel.getByRole("dialog").getByRole("button", { name: "Cerrar" }).tap();

  // Nada desborda el ancho del teléfono.
  for (const page of [iphone, pixel]) expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await captura(estudio, "15-estudio");

  /* ---------- 11. Carga del canal ---------- */
  const delEstudio = sala.de("estudio");
  const porTipo: Record<string, { n: number; bytes: number; max: number }> = {};
  for (const m of delEstudio) {
    const k = (m.payload as { k?: string })?.k ?? m.evento;
    const p = (porTipo[k] ??= { n: 0, bytes: 0, max: 0 });
    p.n++;
    p.bytes += m.bytes;
    p.max = Math.max(p.max, m.bytes);
  }
  console.log("CANAL " + JSON.stringify({ mensajes: delEstudio.length, bytes: delEstudio.reduce((n, m) => n + m.bytes, 0), mayor: Math.max(...delEstudio.map((m) => m.bytes)), porTipo }));
  expect(Math.max(...delEstudio.map((m) => m.bytes))).toBeLessThan(16_000);

  /* ---------- 12. Termina la charla ---------- */
  // Los controles del estudio se esconden solos mientras nadie mueve el mouse: se los acciona directo.
  await estudio.getByRole("button", { name: "Terminar", exact: true }).first().evaluate((b: HTMLElement) => b.click());
  await estudio.getByRole("button", { name: /¿Terminar/ }).first().evaluate((b: HTMLElement) => b.click());
  await expect(iphone.getByText("La charla terminó")).toBeVisible({ timeout: 15_000 });
  await expect(iphone.getByText(/6 ideas/)).toBeVisible();
  await captura(iphone, "16-iphone-resumen");

  expect(erroresIphone).toEqual([]);
  expect(erroresPixel).toEqual([]);
});

test("el 3D crece en el celular con cada idea, sin recargar la slide", async ({ browser }) => {
  test.setTimeout(90_000);
  const sala = crearSala({ retardoMs: 40 });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera", "microphone"], locale: "es-AR" });
  const estudio = await ctx.newPage();
  await sala.conectar(estudio, "estudio");
  const codigo = await estudioEnVivo(estudio, async () => {
    const puntos = ["La voz entra por el micrófono", "La idea se entiende sola", "El público entra con un QR"];
    let lecturas = 0;
    await estudio.route("**/api/decidir", (ruta) =>
      ruta.fulfill({
        json: {
          lectura: { tema: "LiveGuide", tipo: "mecanismo", accion: lecturas++ ? "ampliar" : "nueva", titulo: "Cómo funciona", idea: "Escucha y dibuja.", puntos: puntos.slice(0, lecturas), dato: null, visual_rico: true, visual_idea: "capas", confianza: 0.92 },
          modelo: "e2e",
          ms: 12,
        },
      }),
    );
    await estudio.route("**/api/artista", (ruta) => {
      const { sumar } = ruta.request().postDataJSON() as { sumar?: string[] };
      const escena = `<script type="module">import * as LG from 'lg-kit';LG.titulo('Cómo funciona');const esc=LG.escena3d({autoRotar:false});esc.agregar(LG.pieza('caja'));</script>`;
      const pieza = `const p=LG.pieza('esfera',{tam:[0.3],pos:[caja.max[0]+0.6,0,0]});LG.etiqueta(p,'Pieza nueva');esc.agregar(p);`;
      return ruta.fulfill({ contentType: "text/plain", body: sumar ? pieza : escena });
    });
  });
  const celu = await celular(await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR" }), sala, "celu", codigo);
  await estudio.waitForTimeout(4500);
  await dictar(estudio, "La voz entra por el micrófono y se transcribe mientras hablo con ustedes.");
  // Cada frase con su lectura: el director junta las que caen a menos de 2,5 s de la anterior.
  await estudio.waitForTimeout(3500);
  await dictar(estudio, "Después la idea se entiende sola, sin que nadie toque nada en la computadora.");
  const titulo = "Cómo funciona (interactiva)";
  const rica = celu.locator(`iframe[title="${titulo}"]`);
  await expect.poll(() => rica.evaluate((el) => getComputedStyle(el).opacity).catch(() => "0"), { timeout: 25_000 }).toBe("1");
  // La misma ventana del iframe antes y después: si se recargara, esta marca se perdería.
  await celu.frameLocator(`iframe[title="${titulo}"]`).locator("body").evaluate((b) => (b.dataset.misma = "si"));
  await estudio.waitForTimeout(3500);
  await dictar(estudio, "Y el público entra con un código QR para seguir la charla desde su celular.");
  const dentro = celu.frameLocator(`iframe[title="${titulo}"]`);
  await expect(dentro.locator(".lg-etiqueta", { hasText: "Pieza nueva" })).toHaveCount(1, { timeout: 20_000 });
  await expect(dentro.locator(".lg-titulo")).toContainText("El público entra con un QR");
  await expect(dentro.locator("body")).toHaveAttribute("data-misma", "si");
  await captura(celu, "20-celular-3d-crecido");
});
