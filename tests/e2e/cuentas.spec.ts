import { expect, test, type Page } from "@playwright/test";
import { delEstudio, dictar, juntarErrores, simularSupabase, simularVoz } from "./apoyo";
import { simularCuentas } from "./supabase-falso";

/** Motor de mentira: el director devuelve una idea que pide slide interactiva y el artista la escribe. */
const LECTURA = {
  tema: "Bypass",
  tipo: "proceso",
  accion: "nueva",
  titulo: "Un puente para la sangre",
  idea: "Se usa otra arteria para saltear el tramo tapado.",
  puntos: ["Arteria tapada", "Puente", "Vuelve el flujo"],
  dato: null,
  visual_rico: true,
  visual_idea: "un puente sobre una arteria",
  confianza: 0.92,
};
const SLIDE_RICA = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Interactiva guardada', 'e2e');
</script>`;

async function simularMotor(page: Page) {
  await page.route("**/api/decidir", (ruta) => ruta.fulfill({ json: { lectura: LECTURA, modelo: "e2e", ms: 12 } }));
  await page.route("**/api/artista", (ruta) => ruta.fulfill({ contentType: "text/plain; charset=utf-8", body: SLIDE_RICA }));
}

/** Con el permiso ya dado la cámara se prende sola; si no, hay que tocar «Permitir». */
async function prepararCamara(page: Page) {
  const salir = page.getByRole("button", { name: "Salir en vivo" });
  await page
    .getByRole("button", { name: "Permitir cámara y micrófono" })
    .click({ timeout: 3000 })
    .catch(() => {});
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  return salir;
}

/** En vivo los controles se esconden si el mouse está quieto: se lo mueve y se termina (pide confirmación). */
async function terminar(page: Page) {
  // Arriba, fuera de la slide: sobre el iframe el movimiento no llega a la página.
  await page.mouse.move(700, 40);
  await page.mouse.move(720, 60);
  await page.getByRole("button", { name: "Terminar" }).click();
  await page.getByRole("button", { name: /¿Terminar/ }).click();
}

/** Carpeta de capturas (solo si se pide con LG_CAPTURAS): no ensucia las corridas normales. */
const CAPTURAS = process.env.LG_CAPTURAS;
const captura = async (page: Page, nombre: string, bajar = 0) => {
  if (!CAPTURAS) return;
  await page.evaluate((y) => window.scrollTo(0, y), bajar);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
  await page.evaluate(() => window.scrollTo(0, 0));
};
if (CAPTURAS) test.use({ deviceScaleFactor: 2 });

async function completarRegistro(page: Page) {
  await page.getByRole("button", { name: "Crear cuenta" }).first().click();
  await page.getByLabel("Tu nombre").fill("Ana");
  await page.getByLabel("Mail o usuario").fill("ana@example.com");
  await page.getByLabel("Contraseña").fill("secreta123");
}

test("el registro distingue los límites de envío, de solicitudes y de espera por mail", async ({ page }) => {
  await simularSupabase(page);
  const casos = [
    { error_code: "over_email_send_rate_limit", msg: "Email rate limit exceeded", aviso: /límite de envío de mails/ },
    { error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 27 seconds.", aviso: /Esperá 27 segundos/ },
    { error_code: "over_request_rate_limit", msg: "Too many requests", aviso: /Demasiadas solicitudes/ },
  ];
  let intento = 0;
  await page.route("**/auth/v1/signup**", (ruta) => {
    const { error_code, msg } = casos[intento++];
    return ruta.fulfill({ status: 429, json: { error_code, msg } });
  });
  await page.goto("/entrar");
  await completarRegistro(page);
  for (const { aviso } of casos) {
    await page.locator("form").getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText(aviso);
  }
  expect(intento).toBe(casos.length);
});

test("confirmar el mail vuelve a /entrar del mismo sitio y abre la sesión", async ({ page }) => {
  await simularSupabase(page);
  const base = await simularCuentas(page, { confirmarMail: true });
  await page.goto("/entrar?siguiente=/mis-charlas");
  const destino = new URL("/entrar", page.url()).href;
  await completarRegistro(page);
  const pedido = page.waitForRequest((req) => req.method() === "POST" && new URL(req.url()).pathname === "/auth/v1/signup");
  await page.locator("form").getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByRole("heading", { name: "Revisá tu mail." })).toBeVisible();
  expect(new URL((await pedido).url()).searchParams.get("redirect_to")).toBe(destino);

  // Abrir el enlace del mail carga la app de nuevo con la sesión en el fragmento.
  await page.goto("about:blank");
  await page.goto(destino + "#" + base.fragmentoConfirmacion(base.usuarios[0]));
  await expect(page.getByRole("heading", { name: "Hola, Ana." })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await page.reload();
  await expect(page.getByText("Ingresaste con ana@example.com.")).toBeVisible();
});

test("speaker: crea su cuenta, da una charla, la revisa, aprueba un reel y publica", async ({ page }) => {
  test.setTimeout(120_000);
  const errores = juntarErrores(page);
  await simularVoz(page);
  await simularSupabase(page);
  const base = await simularCuentas(page);
  await simularMotor(page);

  // 1. Cuenta nueva, como speaker.
  await page.goto("/entrar?siguiente=/mis-charlas");
  await captura(page, "01-entrar");
  await page.getByRole("button", { name: "Crear cuenta" }).first().click();
  await page.getByRole("radio", { name: /Doy charlas/ }).check({ force: true });
  await page.getByLabel("Tu nombre").fill("Facu Aranda");
  await page.getByLabel("Mail").fill("facu@ejemplo.com");
  await page.getByLabel("Contraseña").fill("secreta123");
  await captura(page, "02-crear-cuenta");
  await page.locator("form").getByRole("button", { name: "Crear cuenta" }).click();

  // 2. Mis charlas, vacía todavía.
  await expect(page).toHaveURL(/\/mis-charlas$/);
  await expect(page.getByRole("heading", { name: "Mis charlas" })).toBeVisible();
  await expect(page.getByText("Todavía no diste ninguna charla con esta cuenta.")).toBeVisible();
  expect(base.tablas.perfiles).toMatchObject([{ nombre: "Facu Aranda", rol: "speaker" }]);
  await captura(page, "03-mis-charlas-vacia");
  await page.getByRole("main").getByRole("link", { name: "Dar una charla" }).click();

  // 3. La charla.
  await expect(page).toHaveURL(/\/vivo$/);
  const salir = await prepararCamara(page);
  await page.getByPlaceholder(/cómo funciona el corazón/).filter({ visible: true }).fill("cómo se hace un bypass coronario.");
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await salir.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/).first()).toBeVisible();
  // Apenas sale en vivo existe la fila, a nombre del speaker.
  await expect.poll(() => base.tablas.charlas.length).toBe(1);
  expect(base.tablas.charlas[0]).toMatchObject({ estado: "en_vivo", speaker_id: base.usuarios[0].id, titulo: "Cómo se hace un bypass coronario" });
  const charlaId = String(base.tablas.charlas[0].id);

  // El director lee a los 5 s de charla con una frase cerrada.
  await page.waitForTimeout(5500);
  await dictar(page, "Cuando una arteria del corazón se tapa, se le hace un puente con otra arteria.");
  await expect(page.frameLocator('iframe[title="Un puente para la sangre (interactiva)"]').getByText("Interactiva guardada")).toBeVisible({ timeout: 25_000 });
  // La slide queda guardada: primero la base y, cuando pasa la prueba, la interactiva (misma fila).
  await expect.poll(() => base.tablas.slides[0]?.html_rica ?? null, { timeout: 15_000 }).toContain("Interactiva guardada");
  expect(base.tablas.slides).toHaveLength(1);
  expect(base.tablas.slides[0]).toMatchObject({ charla_id: charlaId, orden: 0, titulo: "Un puente para la sangre", tipo: "proceso" });
  expect(String(base.tablas.slides[0].html_base)).toContain("Un puente para la sangre");
  expect(String(base.tablas.slides[0].html_base)).not.toContain("generando");

  // Un reel a mano: se sube a <charla_id>/<reel_id>.ext y queda en borrador.
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "Cortar ahora" }).click();
  await expect.poll(() => base.tablas.reels.length, { timeout: 15_000 }).toBe(1);
  const reel1 = base.tablas.reels[0];
  expect(reel1).toMatchObject({ charla_id: charlaId, estado: "borrador", titulo: "Corte manual", formato: "camara" });
  expect(String(reel1.video_url)).toMatch(new RegExp(`/storage/v1/object/public/clips/${charlaId}/${reel1.id}\\.(mp4|webm)$`));
  expect([...base.clips.keys()].some((k) => k.startsWith(`${charlaId}/${reel1.id}.`))).toBe(true);
  await page.keyboard.press("Escape");

  // 4. Terminar: un paso claro hacia la revisión.
  await page.waitForTimeout(6500); // para que el tramo final dure lo suficiente y sea un reel
  await terminar(page);
  await expect(page.getByRole("heading", { name: "Tu charla terminó." })).toBeVisible();
  const revisar = page.getByRole("link", { name: "Revisar y publicar" });
  await expect(revisar).toBeVisible({ timeout: 20_000 });
  await captura(page, "04-tu-charla-termino");
  expect(base.tablas.charlas[0]).toMatchObject({ estado: "terminada" });
  expect(Number(base.tablas.charlas[0].duracion_s)).toBeGreaterThan(10);
  expect(base.tablas.reels).toHaveLength(2);
  await revisar.click();

  // 5. Revisión.
  await expect(page).toHaveURL(new RegExp(`/mis-charlas/${charlaId}$`));
  await expect(page.getByLabel("Título de la charla")).toHaveValue("Cómo se hace un bypass coronario");
  await expect(page.getByRole("heading", { name: "Slides" })).toBeVisible();
  await expect(page.locator("li[data-estado]")).toHaveCount(2);
  await expect(page.frameLocator('iframe[title="Un puente para la sangre"]').getByText("Un puente para la sangre")).toBeVisible();
  // El reel se sirve desde su ruta del bucket, con su miniatura.
  await expect(page.locator("li[data-estado] video").first()).toHaveAttribute("poster", new RegExp(`/clips/${charlaId}/.+\\.jpg$`));
  await captura(page, "05-revision");

  // Título editable.
  await page.getByLabel("Título de la charla").fill("Bypass coronario, explicado");
  await page.getByLabel("Título de la charla").press("Enter");
  await expect.poll(() => base.tablas.charlas[0].titulo).toBe("Bypass coronario, explicado");

  // Una slide en grande, interactiva.
  await page.getByRole("button", { name: /Abrir la slide 1/ }).click();
  const visor = page.getByRole("dialog");
  await expect(visor.frameLocator("iframe").getByText("Interactiva guardada")).toBeVisible({ timeout: 25_000 });
  await captura(page, "06-slide-en-grande");
  await page.keyboard.press("Escape");
  await expect(visor).toHaveCount(0);

  // Aprobar un reel, descartar el otro y publicar.
  const publicar = page.getByRole("complementary").getByRole("button", { name: "Publicar charla" });
  await page.getByRole("button", { name: "Aprobar «Corte manual»" }).click();
  await page.getByRole("button", { name: "Descartar «Cierre de la charla»" }).click();
  await expect.poll(() => base.tablas.reels.map((r) => r.estado).sort()).toEqual(["aprobado", "descartado"]);
  await expect(page.getByText("1 de 2")).toBeVisible();
  await captura(page, "07-reel-aprobado", 520);
  await publicar.click();

  await expect(page.getByRole("heading", { name: "Publicada" })).toBeVisible();
  const codigo = String(base.tablas.charlas[0].codigo);
  await expect(page.getByTestId("link-publico")).toHaveText(new RegExp(`/s/${codigo}$`));
  expect(base.tablas.charlas[0]).toMatchObject({ estado: "publicada" });
  expect(base.tablas.charlas[0].publicada_en).toBeTruthy();
  expect(base.tablas.reels.map((r) => r.estado).sort()).toEqual(["descartado", "publicado"]);
  await captura(page, "08-publicada");
  if (CAPTURAS) for (const [ruta, clip] of base.clips) if (ruta.endsWith(".jpg")) (await import("node:fs")).writeFileSync(`${CAPTURAS}/_miniatura.jpg`, clip.cuerpo);
  if (CAPTURAS) {
    // Las mismas pantallas en un celular.
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "10-celular-revision");
    await captura(page, "10b-celular-reels", 560);
    await page.getByRole("button", { name: /Abrir la slide 1/ }).click();
    await expect(page.getByRole("dialog").frameLocator("iframe").getByText("Interactiva guardada")).toBeVisible();
    await captura(page, "11-celular-slide");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 6. En «Mis charlas» figura como publicada.
  await page.getByRole("link", { name: "Mis charlas" }).first().click();
  await expect(page).toHaveURL(/\/mis-charlas$/);
  await expect(page.getByRole("link", { name: /Bypass coronario, explicado/ })).toBeVisible();
  await expect(page.getByRole("main").getByText("Publicada")).toBeVisible();
  await captura(page, "09-mis-charlas");

  expect(errores).toEqual([]);
});

test("sin cuenta el vivo anda como siempre y no guarda nada; al terminar invita a crear una", async ({ page }) => {
  const errores = juntarErrores(page);
  await simularVoz(page);
  const supabase = await simularSupabase(page);
  const base = await simularCuentas(page);
  await simularMotor(page);

  await page.goto("/vivo");
  const salir = await prepararCamara(page);
  await salir.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/).first()).toBeVisible();
  await page.waitForTimeout(2500);
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "Cortar ahora" }).click();
  // El reel se sube por el camino del vivo: carpeta del código de sala.
  await expect.poll(() => [...base.clips.keys()].length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect([...base.clips.keys()][0]).toMatch(/^[A-Z]{5}\/reel-1-\d+\.(mp4|webm)$/);
  await expect.poll(() => delEstudio(supabase.enviados, "reel").length).toBeGreaterThan(0);
  await page.keyboard.press("Escape");

  await terminar(page);
  await expect(page.getByRole("heading", { name: "Tu charla terminó." })).toBeVisible();
  await expect(page.getByText(/Sin cuenta, la charla quedó solo en esta pantalla/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Crear cuenta para guardar la próxima" })).toHaveAttribute("href", "/entrar?siguiente=/vivo");
  await expect(page.getByRole("link", { name: "Revisar y publicar" })).toHaveCount(0);
  expect(base.tablas.charlas).toEqual([]);
  expect(base.pedidos.filter((p) => p.startsWith("rest POST"))).toEqual([]);
  expect(errores).toEqual([]);
});

test("cuentas: ingresar con datos malos avisa; las charlas de otra cuenta no se ven; salir cierra", async ({ page }) => {
  await simularSupabase(page);
  const base = await simularCuentas(page);
  const ana = base.crearUsuario("ana@ejemplo.com", "clave-de-ana", { nombre: "Ana", rol: "speaker" });
  const beto = base.crearUsuario("beto@ejemplo.com", "clave-de-beto", { nombre: "Beto", rol: "oyente" });
  base.tablas.charlas.push({ id: "aaaaaaaa-0000-4000-8000-000000000001", codigo: "ANAAA", speaker_id: ana.id, titulo: "La charla de Ana", estado: "terminada", creado_en: "2026-12-12T10:00:00Z", empezo_en: "2026-12-12T10:00:00Z", duracion_s: 300, paleta: null });

  // Sin cuenta, la pantalla explica y lleva a ingresar.
  await page.goto("/mis-charlas");
  await expect(page.getByRole("heading", { name: "Ingresá para ver tus charlas." })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/entrar\?siguiente=%2Fmis-charlas$/);

  await page.getByLabel("Mail").fill("beto@ejemplo.com");
  await page.getByLabel("Contraseña").fill("no-es-esta");
  await page.locator("form").getByRole("button", { name: "Ingresar" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("El mail o la contraseña no coinciden.");

  await page.getByLabel("Contraseña").fill("clave-de-beto");
  await page.locator("form").getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/mis-charlas$/);
  await expect(page.getByText("Todavía no diste ninguna charla con esta cuenta.")).toBeVisible();
  expect(beto.id).not.toBe(ana.id);

  // La charla de Ana no es de Beto: ni en la lista ni por link directo.
  await page.goto("/mis-charlas/aaaaaaaa-0000-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "No encontramos esa charla." })).toBeVisible();

  // Salir desde el menú de la cuenta.
  await page.getByRole("button", { name: "Cuenta de Beto" }).click();
  await page.getByRole("menuitem", { name: "Salir" }).click();
  await expect(page.getByRole("heading", { name: "Ingresá para ver tus charlas." })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("sb-kvvpcgvcoheneqvcgtmf-auth-token"))).toBeNull();

  // Se puede ingresar solo con el usuario: se completa con @liveguide.test.
  base.crearUsuario("speackertest@liveguide.test", "speackertest", { nombre: "Speaker de prueba", rol: "speaker", usuario: "speackertest" });
  await page.goto("/entrar");
  if (CAPTURAS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "12-celular-entrar");
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await page.getByLabel("Mail o usuario").fill("SpeackerTest");
  await page.getByLabel("Contraseña").fill("speackertest");
  await page.locator("form").getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(base.pedidos).toContain("auth POST token");
  // El menú de cuenta de la barra del inicio.
  await page.getByRole("button", { name: "Cuenta de Speaker de prueba" }).click();
  await expect(page.getByRole("menuitem", { name: "Mis charlas" })).toBeVisible();
  await captura(page, "13-inicio-menu-de-cuenta");
});
