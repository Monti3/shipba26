import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { juntarErrores, redSupabase, simularVoz } from "./apoyo";

/**
 * Cámara del celular: la PC muestra un QR privado, el teléfono lo abre y su video llega a
 * la PC por WebRTC de verdad (dos contextos del mismo Chromium, cámaras de mentira).
 * La señalización pasa por una red de Supabase simulada (`redSupabase`); con
 * E2E_SUPABASE_REAL=1 usa el proyecto real.
 */

const CAPTURAS = process.env.E2E_CAPTURAS ?? null;
const REAL = process.env.E2E_SUPABASE_REAL === "1";
const foto = async (pagina: Page, nombre: string) => {
  if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
};

async function abrirEstudio(browser: Browser, red: ReturnType<typeof redSupabase>) {
  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "es-AR", permissions: ["camera", "microphone"] });
  if (!REAL) await red.conectar(contexto);
  const pc = await contexto.newPage();
  await simularVoz(pc);
  await pc.route("**/api/decidir", (ruta) => ruta.fulfill({ status: 503, json: { error: "sin motor en e2e" } }));
  const errores = juntarErrores(pc);
  await pc.goto("/vivo");
  await expect(pc.getByRole("heading", { name: "Antes de salir en vivo" })).toBeVisible();
  const permitir = pc.getByRole("button", { name: "Permitir cámara y micrófono" });
  // Con el permiso ya dado la cámara se prende sola; si no, se pide.
  await permitir.click({ timeout: 3000 }).catch(() => {});
  await expect(pc.getByRole("button", { name: "Salir en vivo" })).toBeEnabled({ timeout: 20_000 });
  return { contexto, pc, errores };
}

async function abrirCelular(browser: Browser, red: ReturnType<typeof redSupabase>, baseURL: string, url: string) {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  void _;
  const contexto = await browser.newContext({ ...pixel, deviceScaleFactor: 2, locale: "es-AR", permissions: ["camera", "microphone"], baseURL });
  if (!REAL) await red.conectar(contexto);
  const cel = await contexto.newPage();
  const errores = juntarErrores(cel);
  await cel.goto(url);
  return { contexto, cel, errores };
}

/** «Escanea» el QR privado que dibuja la PC: lo pasa a píxeles y lo decodifica, como una cámara. */
async function escanearQr(pc: Page): Promise<string> {
  const svg = pc.locator("svg[data-qr-privado]");
  await expect(svg).toBeVisible();
  const { datos, lado } = await svg.evaluate(async (el) => {
    const lado = 620;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(el))}`;
    await img.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = lado;
    const ctx = lienzo.getContext("2d")!;
    ctx.drawImage(img, 0, 0, lado, lado);
    return { datos: Array.from(ctx.getImageData(0, 0, lado, lado).data), lado };
  });
  const leido = jsQR(new Uint8ClampedArray(datos), lado, lado);
  expect(leido, "el QR privado se tiene que poder leer").not.toBeNull();
  return leido!.data;
}

/** De dónde sale el video de la vista previa del estudio y si corre. */
const videoDe = (pagina: Page, selector: string) =>
  pagina.locator(selector).first().evaluate((el) => {
    const v = el as HTMLVideoElement;
    const pista = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
    return { ancho: v.videoWidth, alto: v.videoHeight, cuadros: v.getVideoPlaybackQuality().totalVideoFrames, remota: pista ? !/fake/i.test(pista.label) : null, viva: pista?.readyState === "live" };
  });

async function esperarVideo(pagina: Page, selector: string, remota: boolean) {
  await expect.poll(async () => (await videoDe(pagina, selector)).remota, { timeout: 20_000 }).toBe(remota);
  const antes = await videoDe(pagina, selector);
  await expect.poll(async () => (await videoDe(pagina, selector)).cuadros, { timeout: 10_000 }).toBeGreaterThan(antes.cuadros + 5);
  return videoDe(pagina, selector);
}

const PREVIA = 'section[aria-label="Vista previa de cámara"] video';
const FLOTANTE = '[aria-label="Tu cámara. Arrastrala a otra esquina."] video';

test("preparación: QR privado, emparejar, video del celular en la PC, girar y desconectar", async ({ browser, baseURL }) => {
  const red = redSupabase();
  const { contexto, pc, errores } = await abrirEstudio(browser, red);

  // 1. El QR privado: solo en el panel del speaker, con el aviso.
  await pc.getByRole("button", { name: /Usar la cámara del celular/ }).click();
  const panel = pc.getByRole("dialog", { name: "Usar la cámara del celular" });
  await expect(panel.getByText("No lo proyectes ni lo compartas.", { exact: false })).toBeVisible();
  await expect(panel.getByText(/Vence en 0[34]:\d\d/)).toBeVisible();
  await expect(panel.locator("[data-estado-celular]")).toHaveText("Esperando al celular");
  await foto(pc, "01-pc-qr-privado");
  const url = await escanearQr(pc);
  expect(url).toMatch(new RegExp(`^${baseURL}/camara/[0-9a-z]{7}[A-Za-z0-9_-]{44}$`));

  // 2. El teléfono abre el enlace y se conecta con un toque.
  const telefono = await abrirCelular(browser, red, baseURL!, url);
  const { cel } = telefono;
  await expect(cel.getByRole("heading", { name: "Este celular va a ser la cámara de tu charla" })).toBeVisible();
  await foto(cel, "02-cel-inicio");
  await cel.getByRole("button", { name: "Conectar cámara" }).click();
  await expect(cel.getByRole("status")).toHaveText(/Transmitiendo a la PC · \d+p/, { timeout: 20_000 });

  // 3. La PC recibe el video del celular y lo usa en la vista previa.
  await expect(panel.locator("[data-estado-celular]")).toHaveText(/Cámara del celular activa · \d+p/, { timeout: 20_000 });
  await expect(panel.locator("svg[data-qr-privado]")).toHaveCount(0);
  const enPc = await esperarVideo(pc, PREVIA, true);
  expect(enPc.ancho).toBeGreaterThan(0);
  await esperarVideo(pc, 'video[aria-label="Lo que manda el celular"]', true);
  await foto(pc, "03-pc-celular-activo");
  await foto(cel, "04-cel-transmitiendo");

  // 4. Frontal ↔ trasera desde el teléfono, sin cortar el video.
  const girar = cel.getByRole("button", { name: "Cambiar entre cámara frontal y trasera" });
  const lado = await girar.innerText();
  await girar.click();
  await expect(girar).not.toHaveText(lado);
  await expect(cel.getByRole("status")).toHaveText(/Transmitiendo a la PC/);
  await esperarVideo(pc, PREVIA, true);
  await foto(cel, "05-cel-otra-camara");

  // 5. Cambio en caliente desde la PC: a la cámara de la PC y de vuelta al celular.
  await panel.getByRole("button", { name: "PC", exact: true }).click();
  await esperarVideo(pc, PREVIA, false);
  await panel.getByRole("button", { name: "Celular", exact: true }).click();
  await esperarVideo(pc, PREVIA, true);
  await panel.getByRole("button", { name: "Listo" }).click();
  await expect(pc.getByRole("button", { name: /Cámara del celular activa/ })).toBeVisible();
  await foto(pc, "06-pc-preparacion-con-celular");

  // 6. Desconectar desde el teléfono: la PC vuelve a su cámara y avisa.
  await cel.getByRole("button", { name: "Desconectar" }).click();
  await expect(cel.getByRole("heading", { name: "Desconectado" })).toBeVisible();
  await expect(pc.locator("[data-aviso-celular]")).toHaveText("El celular se desconectó: volví a la cámara de la PC.");
  await esperarVideo(pc, PREVIA, false);
  await foto(pc, "07-pc-volvio-a-su-camara");
  await foto(cel, "08-cel-desconectado");

  // Por la señalización no viajó nada legible (ni SDP ni direcciones IP).
  if (!REAL) {
    const sobres = red.trafico.filter((t) => t.canal.startsWith("cam:"));
    expect(sobres.length).toBeGreaterThan(4);
    expect(JSON.stringify(sobres)).not.toMatch(/candidate|a=fingerprint|m=video/);
    // Y al público no le llega nada de la cámara del celular.
    expect(JSON.stringify(red.trafico.filter((t) => !t.canal.startsWith("cam:")))).not.toMatch(/camara\//);
  }
  expect(errores).toEqual([]);
  expect(telefono.errores).toEqual([]);
  await telefono.contexto.close();
  await contexto.close();
});

test("en vivo: el QR se pide a propósito, el speaker confirma, y si el celular se cae vuelve la cámara de la PC", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const red = redSupabase();
  const { contexto, pc, errores } = await abrirEstudio(browser, red);
  await pc.getByRole("button", { name: "Salir en vivo" }).click();
  await expect(pc.getByText(/En vivo · \d\d:\d\d/)).toBeVisible();
  await esperarVideo(pc, FLOTANTE, false);

  // En vivo el QR no aparece solo: primero el aviso de que es privado.
  await pc.keyboard.press("c");
  const panel = pc.getByRole("dialog", { name: "Usar la cámara del celular" });
  await expect(panel.getByText("Si esta pantalla se está proyectando, el público lo vería.", { exact: false })).toBeVisible();
  await expect(panel.locator("svg[data-qr-privado]")).toHaveCount(0);
  await foto(pc, "09-pc-vivo-qr-oculto");
  await panel.getByRole("button", { name: "Mostrar el QR privado" }).click();
  const url = await escanearQr(pc);

  // El QR del público y el privado no conviven: abrir el del público tapa y saca el privado.
  await pc.keyboard.press("q");
  await expect(pc.getByRole("dialog", { name: "Entrar desde el celular" })).toBeVisible();
  await expect(pc.locator("svg[data-qr-privado]")).toHaveCount(0);
  await pc.keyboard.press("Escape");
  await expect(pc.locator("svg[data-qr-privado]")).toBeVisible();

  // El celular escanea; en vivo la PC pregunta antes de dejar entrar su video.
  const telefono = await abrirCelular(browser, red, baseURL!, url);
  const { cel } = telefono;
  await cel.getByRole("button", { name: "Conectar cámara" }).click();
  await expect(panel.getByRole("heading", { name: "¿Es tu celular?" })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText("Pixel 7")).toBeVisible();
  await expect(cel.getByRole("status")).toHaveText("Aceptá este celular desde la PC");
  await foto(pc, "10-pc-vivo-confirmar");
  await foto(cel, "11-cel-esperando-confirmacion");
  expect((await videoDe(pc, FLOTANTE)).remota).toBe(false);
  await panel.getByRole("button", { name: "Sí, conectar" }).click();

  // Entra el video, el panel se corre solo y la charla sigue.
  await expect(pc.locator("[data-aviso-celular]")).toHaveText("Cámara del celular activa.", { timeout: 20_000 });
  await expect(panel).toHaveCount(0);
  await esperarVideo(pc, FLOTANTE, true);
  await foto(pc, "12-pc-vivo-con-celular");

  // Un segundo teléfono con el mismo QR queda afuera: es de un solo uso.
  const intruso = await abrirCelular(browser, red, baseURL!, url);
  await intruso.cel.getByRole("button", { name: "Conectar cámara" }).click();
  await expect(intruso.cel.getByRole("heading", { name: "Este QR ya se usó" })).toBeVisible({ timeout: 15_000 });
  await foto(intruso.cel, "13-cel-qr-usado");
  await intruso.contexto.close();
  await esperarVideo(pc, FLOTANTE, true);

  // Se cae el celular sin avisar (se queda sin batería): la PC lo nota, reintenta y vuelve a su cámara.
  await telefono.contexto.close();
  await expect(pc.locator("[data-aviso-celular]")).toHaveText("Se cortó el celular: volví a la cámara de la PC. Sigo reintentando.", { timeout: 40_000 });
  await esperarVideo(pc, FLOTANTE, false);
  await expect(pc.getByRole("button", { name: /Sin señal del celular: usando la cámara de la PC/ })).toBeVisible();
  await foto(pc, "14-pc-vivo-celular-caido");
  await expect(pc.getByText(/En vivo · \d\d:\d\d/)).toBeVisible();

  expect(errores).toEqual([]);
  await contexto.close();
});

test("un QR vencido o un enlace cualquiera no emparejan", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const red = redSupabase();
  const { contexto, pc } = await abrirEstudio(browser, red);
  await pc.clock.install();
  await pc.getByRole("button", { name: /Usar la cámara del celular/ }).click();
  const panel = pc.getByRole("dialog", { name: "Usar la cámara del celular" });
  const url = await escanearQr(pc);

  // Pasan los cinco minutos sin que nadie escanee: la PC retira el QR.
  await pc.clock.fastForward("05:01");
  await expect(panel.getByText("El QR venció sin que nadie lo escanee.", { exact: false })).toBeVisible();
  await expect(panel.locator("svg[data-qr-privado]")).toHaveCount(0);
  await foto(pc, "15-pc-qr-vencido");

  // Un teléfono con el reloj corrido lo sabe solo, sin pedir cámara ni hablar con nadie.
  const tarde = await abrirCelular(browser, red, baseURL!, "/");
  await tarde.cel.clock.install({ time: Date.now() + 6 * 60_000 });
  await tarde.cel.goto(url);
  await expect(tarde.cel.getByRole("heading", { name: "Este QR venció" })).toBeVisible();
  await foto(tarde.cel, "16-cel-qr-vencido");
  await tarde.contexto.close();

  // Con el reloj bien (o atrasado) el teléfono pregunta, y la PC, que es la que manda, dice que venció.
  const atrasado = await abrirCelular(browser, red, baseURL!, url);
  await atrasado.cel.getByRole("button", { name: "Conectar cámara" }).click();
  await expect(atrasado.cel.getByRole("heading", { name: "Este QR venció" })).toBeVisible({ timeout: 15_000 });
  await atrasado.contexto.close();

  // Un enlace inventado ni siquiera ofrece conectar.
  const cualquiera = await abrirCelular(browser, red, baseURL!, "/camara/no-es-un-token");
  await expect(cualquiera.cel.getByRole("heading", { name: "Este enlace no sirve" })).toBeVisible();
  await expect(cualquiera.cel.getByRole("button", { name: "Conectar cámara" })).toHaveCount(0);
  await foto(cualquiera.cel, "17-cel-enlace-invalido");
  await cualquiera.contexto.close();
  await contexto.close();
});

test("el QR privado no existe en las pantallas del público", async ({ page }) => {
  for (const ruta of ["/vivo/qr?codigo=KQXTR", "/s/KQXTR"]) {
    await page.goto(ruta);
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(await page.content()).not.toMatch(/\/camara\/|data-qr-privado/);
  }
});
