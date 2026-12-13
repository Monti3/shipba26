import { expect, test, type Request } from "@playwright/test";
import { delEstudio, dictar, juntarErrores, simularSupabase, simularVoz } from "./apoyo";

/** Lo que devolvería el director: una idea nueva que pide slide interactiva. */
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

/** Lo que devolvería el artista: usa three.js y el kit, así prueba el CORS de /vendor y /kit desde el iframe aislado. */
const SLIDE_RICA = `<script type="module">
import * as THREE from 'three';
import * as LG from 'lg-kit';
LG.titulo('Kit cargado', 'three r' + THREE.REVISION);
</script>`;

test("inicio → estudio: preparar, salir en vivo, generar una slide y cortar un reel", async ({ page }) => {
  const errores = juntarErrores(page);
  await simularVoz(page);
  const supabase = await simularSupabase(page);

  const pedidos: { ruta: string; cuerpo: Record<string, unknown> }[] = [];
  const anotar = (ruta: string, req: Request) => pedidos.push({ ruta, cuerpo: req.postDataJSON() });
  await page.route("**/api/decidir", async (ruta) => {
    anotar("decidir", ruta.request());
    await ruta.fulfill({ json: { lectura: LECTURA, modelo: "e2e", ms: 12 } });
  });
  await page.route("**/api/artista", async (ruta) => {
    anotar("artista", ruta.request());
    await ruta.fulfill({ contentType: "text/plain; charset=utf-8", body: SLIDE_RICA });
  });

  // 1. Inicio
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("La presentación se arma a la velocidad de tu voz.");
  await page.getByRole("link", { name: "Dar una charla" }).first().click();

  // 2. Preparación
  await expect(page).toHaveURL(/\/vivo$/);
  await expect(page.getByRole("heading", { name: "Antes de salir en vivo" })).toBeVisible();
  const iniciar = page.getByRole("button", { name: "Salir en vivo" });
  // Playwright concede ambos permisos antes de montar y el estudio conecta solo.
  await expect(iniciar).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByLabel("Cámara", { exact: true }).locator("option").first()).toBeAttached();

  // El speaker presenta en otra ventana y conserva los controles del estudio.
  await page.keyboard.press("p");
  const abrir = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Abrir ventana de presentación" }).click();
  const proyector = await abrir;
  await expect(proyector).toHaveURL(/vivo\/presentacion/);
  await expect(proyector.getByText("Clic para pantalla completa")).toBeVisible();
  await page.bringToFront();

  // 3. En vivo
  await iniciar.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/)).toBeVisible();
  await expect(page.getByText("Empezá a hablar.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Mostrar QR para el público/ })).toBeVisible();

  // Acumular video suficiente para el corte manual.
  await page.waitForTimeout(5500);
  await dictar(page, "Cuando una arteria del corazón se tapa, se le hace un puente con otra arteria.");
  await expect(page.getByText("puente con otra arteria.")).toBeVisible();

  // 4. La slide aparece y la interactiva pasa la prueba dentro del iframe aislado
  // Al público viaja por el enlace v2: la slide nueva con el orden del tablero.
  await expect.poll(() => delEstudio(supabase.enviados, "slide").some((m) => m.orden?.length === 1)).toBe(true);
  const base = page.frameLocator('iframe[title="Un puente para la sangre"]');
  await expect(base.getByText("Un puente para la sangre")).toBeVisible();
  // La interactiva recién viaja como «lista» cuando pasó la prueba en el iframe.
  await expect.poll(() => delEstudio(supabase.enviados, "rica").some((m) => m.estado === "lista"), { timeout: 20000 }).toBe(true);
  const rica = page.frameLocator('iframe[title="Un puente para la sangre (interactiva)"]');
  await expect(rica.getByText("Kit cargado")).toBeVisible();
  await expect(rica.getByText(/three r\d+/)).toBeVisible();

  // Mismo dibujo de base y misma interactiva en la proyección.
  await expect(proyector.frameLocator('iframe[title="Un puente para la sangre (interactiva)"]').getByText("Kit cargado")).toBeVisible();
  const selector = 'iframe[title="Un puente para la sangre"]';
  const dibujo = await page.frameLocator(selector).locator(".bz").innerHTML();
  expect(dibujo).toContain("<svg");
  expect(await proyector.frameLocator(selector).locator(".bz").innerHTML()).toEqual(dibujo);
  await page.keyboard.press("p");
  const termina = proyector.waitForEvent("close");
  await page.getByRole("button", { name: "Dejar de presentar" }).click();
  await termina;

  expect(pedidos.map((p) => p.ruta)).toEqual(["decidir", "artista"]);
  expect(String(pedidos[0].cuerpo.ventana)).toContain("se le hace un puente");
  expect(pedidos[1].cuerpo).toMatchObject({ titulo: LECTURA.titulo, visualIdea: LECTURA.visual_idea });

  // 5. Cortar un reel
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "Cortar ahora" }).click();
  await expect(page.locator("aside li")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Reproducir «Corte manual/ })).toBeVisible();
  await page.getByRole("button", { name: /Reproducir «Corte manual/ }).click();
  await expect(page.locator("aside video[controls]")).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => supabase.subidas.length).toBeGreaterThan(0);

  // 6. Terminar
  await page.keyboard.press("r");
  await page.mouse.move(80, 40);
  await page.getByRole("button", { name: "Terminar" }).click();
  await page.getByRole("button", { name: "¿Terminar la charla? Sí" }).click();
  await expect(page.getByRole("heading", { name: "Tu charla terminó." })).toBeVisible();
  await expect(page.getByText(/de charla · 1 slide · [1-9] reel/)).toBeVisible();

  expect(errores).toEqual([]);
});

test("sin ningún motor de voz (sin reconocimiento ni claves) igual se sale en vivo y lo dice", async ({ page }) => {
  const errores = juntarErrores(page);
  await simularSupabase(page);
  // Navegador sin reconocimiento de voz (Firefox) y servidor sin claves de transcripción (e2e).
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
  });
  await page.goto("/vivo");
  const salir = page.getByRole("button", { name: "Salir en vivo" });
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByTestId("falta-voz")).toContainText("Sin subtítulos");
  await expect(page.getByText("Salís sin subtítulos: la cámara, los reels y el público andan igual.")).toBeVisible();
  await salir.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/).first()).toBeVisible();
  expect(errores).toEqual([]);
});

test("la guardia de /api corre de verdad en el build", async ({ page, playwright, baseURL }) => {
  await page.goto("/vivo");
  const cuerpo = JSON.stringify({});
  const pedir = () =>
    page.evaluate(async (body) => {
      const r = await fetch("/api/artista", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      return r.status;
    }, cuerpo);

  // Desde la app, con la cookie que entregó el proxy: pasa la guardia y recién falla la validación (400).
  expect(await pedir()).toBe(400);

  // Desde afuera (sin Origin ni cookie): ni llega a la ruta.
  const externo = await playwright.request.newContext({ baseURL });
  const sinOrigen = await externo.post("/api/artista", { data: {} });
  expect(sinOrigen.status()).toBe(403);
  const sinSesion = await externo.post("/api/artista", { data: {}, headers: { Origin: baseURL! } });
  expect(sinSesion.status()).toBe(401);
  expect(await sinSesion.json()).toMatchObject({ codigo: "sesion" });
  await externo.dispose();

  // La cookie no se puede leer desde JavaScript.
  expect(await page.evaluate(() => document.cookie)).not.toContain("lg_sesion");

  // Y el límite de tasa corta una ráfaga (12 por minuto por sesión).
  const estados: number[] = [];
  for (let i = 0; i < 14; i++) estados.push(await pedir());
  expect(estados.filter((e) => e === 429).length).toBeGreaterThan(0);
  expect(estados[0]).toBe(400);
});

test("headers de seguridad, sin romper el CORS de las slides", async ({ request }) => {
  const pagina = await request.get("/");
  const h = pagina.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("SAMEORIGIN");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(h["permissions-policy"]).toContain("camera=(self)");
  expect(h["x-powered-by"]).toBeUndefined();
  for (const archivo of ["/kit/lg-kit.js", "/vendor/three/three.module.js"]) {
    const r = await request.get(archivo);
    expect(r.status(), archivo).toBe(200);
    expect(r.headers()["access-control-allow-origin"], archivo).toBe("*");
  }
});

test("una dirección que no existe muestra el 404 de LiveGuide", async ({ page }) => {
  const r = await page.goto("/no-existe");
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Acá no hay ninguna charla." })).toBeVisible();
  await page.getByRole("link", { name: "Ir al inicio" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("el registro del navegador junta latencias y se lee en /diagnostico", async ({ page }) => {
  await page.goto("/vivo");
  await page.evaluate(() => fetch("/api/artista", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
  await page.evaluate(() => void Promise.reject(new Error("falla de prueba e2e")));
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __lg: { registro: () => { nombre: string }[] } }).__lg.registro().map((e) => e.nombre),
      ),
    )
    .toEqual(expect.arrayContaining(["/api/artista", "promesa"]));
  // Queda guardado y se puede leer después, en otra página.
  await page.waitForTimeout(1000);
  await page.goto("/diagnostico");
  await expect(page.getByRole("heading", { name: "Qué pasó en este navegador" })).toBeVisible();
  await expect(page.getByText("falla de prueba e2e")).toBeVisible();
  await expect(page.getByRole("cell", { name: "/api/artista" })).toBeVisible();
});
