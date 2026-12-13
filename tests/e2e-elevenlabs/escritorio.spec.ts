import { expect, test, type Request } from "@playwright/test";
import { juntarErrores, simularSupabase } from "../e2e/apoyo";
import { CAPTURAS, estadoFalso, modoFalso, prepararCamara, salirEnVivo } from "./apoyo";

const LECTURA = {
  tema: "Bypass",
  tipo: "proceso",
  accion: "nueva",
  titulo: "Un puente para la sangre",
  idea: "Se usa otra arteria para saltear el tramo tapado.",
  puntos: ["Arteria tapada", "Puente", "Vuelve el flujo"],
  dato: null,
  visual_rico: false,
  visual_idea: null,
  confianza: 0.92,
};

test.beforeEach(async ({ page }) => {
  await simularSupabase(page);
});

test("ElevenLabs en vivo: token del servidor, PCM 16 kHz, parciales y frases que llegan al director", async ({ page }) => {
  await modoFalso("normal");
  const errores = juntarErrores(page);
  const ventanas: string[] = [];
  await page.route("**/api/decidir", async (ruta, req: Request) => {
    ventanas.push(String(req.postDataJSON()?.ventana ?? ""));
    await ruta.fulfill({ json: { lectura: LECTURA, modelo: "e2e", ms: 12 } });
  });
  const tokens: string[] = [];
  page.on("response", async (r) => {
    if (r.url().endsWith("/api/transcribir/token")) tokens.push(await r.text());
  });

  await page.goto("/vivo");
  await prepararCamara(page);
  await expect(page.getByText(/Español · ElevenLabs en vivo/)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/1-preparacion-escritorio.png` });
  await page.getByRole("button", { name: "Salir en vivo" }).click();

  // Parcial en vivo y después la frase cerrada.
  await expect(page.getByText(/hoy les voy a contar/i).first()).toBeVisible();
  await expect(page.getByText(/^ElevenLabs( · \d+,\d s)?$/)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/2-parcial-escritorio.png` });
  await expect(page.getByText(/bypass coronario\./).first()).toBeVisible();
  // Latencia de la frase en el estado de voz (y el detalle completo en el título).
  await expect(page.locator('[title^="ElevenLabs en vivo · "]')).toHaveAttribute("title", /final \d+,\d s/);
  await expect(page.getByText(/^ElevenLabs · \d+,\d s$/)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/3-frase-escritorio.png` });

  // La frase llegó al director como Segmento.
  await expect.poll(() => ventanas.join(" "), { timeout: 20_000 }).toContain("bypass coronario");

  const falso = await estadoFalso();
  const c = falso.conexiones[0];
  expect(c.query).toMatchObject({
    model_id: "scribe_v2_realtime",
    audio_format: "pcm_16000",
    language_code: "es",
    commit_strategy: "vad",
    include_timestamps: "true",
    token: "(presente)",
  });
  expect(c.errores).toEqual([]);
  expect(c.pedazos).toBeGreaterThan(20);
  // Pedazos de 100 ms: 1600 muestras cada uno.
  expect(c.muestras / c.pedazos).toBe(1600);
  // La pista del micrófono (falso de Chrome) trae señal de verdad.
  expect(c.maxRms).toBeGreaterThan(0.001);
  // El navegador nunca ve la clave: solo tokens de un solo uso.
  expect(tokens.length).toBeGreaterThan(0);
  for (const t of tokens) expect(t).not.toContain("clave-falsa-e2e");
  expect(falso.rechazos).toEqual([]);
  expect(errores).toEqual([]);
});

test("ElevenLabs en vivo: si se corta, reconecta con token nuevo y la charla sigue", async ({ page }) => {
  await modoFalso("cortar");
  await page.route("**/api/decidir", (ruta) => ruta.fulfill({ json: { lectura: LECTURA, modelo: "e2e", ms: 12 } }));
  await salirEnVivo(page);
  await expect(page.getByText(/bypass coronario\./).first()).toBeVisible();
  // La segunda frase llega por la conexión nueva.
  await expect(page.getByText(/puente de otra vena\./).first()).toBeVisible({ timeout: 25_000 });
  await page.screenshot({ path: `${CAPTURAS}/4-reconexion-escritorio.png` });
  const falso = await estadoFalso();
  expect(falso.conexiones.length).toBeGreaterThanOrEqual(2);
  expect(falso.conexiones[0].cerrada).toBe(1011);
  // Token nuevo (un solo uso) y contexto: lo último que se dijo.
  expect(new Set(falso.usados).size).toBe(falso.usados.length);
  expect(falso.conexiones[1].previo).toMatch(/coronario\.$/);
  expect(falso.conexiones[1].previo!.length).toBeLessThanOrEqual(50);
  await expect(page.getByText(/^ElevenLabs( · \d+,\d s)?$/)).toBeVisible();
});

test("Mesa de pruebas: ElevenLabs en vivo seleccionable en el micrófono", async ({ page }) => {
  await modoFalso("normal");
  await page.goto("/vivo");
  await prepararCamara(page);
  await page.keyboard.press("h");
  const mesa = page.getByRole("complementary", { name: "Mesa de pruebas del motor" });
  await mesa.getByRole("radio", { name: "Micrófono" }).click();
  const opcion = mesa.getByRole("radio", { name: "ElevenLabs en vivo" });
  await expect(opcion).toBeVisible();
  await opcion.click();
  await expect(mesa.getByText(/Scribe v2 Realtime: parciales mientras hablás/)).toBeVisible();
  await mesa.getByRole("button", { name: "Escuchar" }).click();
  await expect(mesa.getByText(/Latencia · parcial \d+,\d s · final \d+,\d s/)).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${CAPTURAS}/5-mesa-escritorio.png` });
  await mesa.getByRole("button", { name: "Detener micrófono" }).click();
});
