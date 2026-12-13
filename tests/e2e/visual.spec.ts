import { expect, test } from "@playwright/test";
import { dictar, simularSupabase, simularVoz } from "./apoyo";

test.use({ reducedMotion: "reduce", viewport: { width: 960, height: 600 }, deviceScaleFactor: 0.55 });
test("ampliar cambia el mismo mundo, sin artista ni otra slide", async ({ page }) => {
  test.setTimeout(180000);
  await simularVoz(page);
  const canal = await simularSupabase(page);
  let artistas = 0;
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 230));
  });
  await page.route("**/api/artista", (r) => {
    artistas++;
    return r.abort();
  });
  const pasos = [
    ["Veamos un transistor abierto.", "abrir"],
    ["Cerremos la compuerta.", "cerrar"],
    ["La abrimos de nuevo.", "abrir"],
    ["Una persona.", "humano"],
    ["Nos achicamos mil veces.", "reducir"],
    ["Placa electrónica.", "placa"],
    ["El chip que tiene adentro.", "interior"],
    ["Los diez pisos.", "capas"],
    ["El pistón de la biela.", "mecanismo"],
  ] as const;
  const entradas: string[] = [];
  await page.route("**/api/decidir", async (r) => {
    const { nuevo, escena } = r.request().postDataJSON();
    expect(escena.v).toBe(1);
    entradas.push(nuevo);
    const accion = pasos.find(([texto]) => texto === nuevo)?.[1];
    await r.fulfill({
      json: {
        lectura: {
          tema: "Prueba",
          titulo: "Mecanismos",
          tipo: "mecanismo",
          idea: nuevo,
          puntos: [],
          dato: null,
          confianza: 0.99,
          accion: entradas.length === 1 ? "nueva" : "ampliar",
          visual_rico: true,
          visual_idea: nuevo,
          visual: {
            accion,
            evidencia: nuevo,
            valor: accion === "capas" ? 10 : accion === "reducir" ? 1000 : null,
            certeza: 1,
          },
        },
      },
    });
  });
  await page.goto("/vivo?escena=1");
  await expect(page.getByRole("button", { name: "Salir en vivo" }).first()).toBeEnabled({ timeout: 20_000 });
  await page.getByRole("button", { name: "Salir en vivo" }).click();
  await expect(page.getByText("Empezá a hablar.")).toBeVisible();
  const host = page.getByTestId("escena-viva"),
    canvas = host.locator("canvas").first();
  for (const [i, [texto, accion]] of pasos.entries()) {
    await dictar(page, texto);
    await expect(canvas).toHaveAttribute("data-frame", String(i + 1), { timeout: 18000 });
    await expect(host).toHaveAttribute("data-motor", "3D");
    if (!i) await canvas.evaluate((el) => el.setAttribute("data-test-original", "si"));
    await expect(canvas).toHaveAttribute("data-test-original", "si");
    if (i < 3) await expect(host).toContainText(i === 1 ? "Cerrado" : "Abierto");
    if (process.env.CAPTURAS_LG) {
      await page.waitForTimeout(150);
      await page.screenshot({ path: "/tmp/lg-" + accion + ".jpg" });
    }
  }
  expect(entradas).toEqual(pasos.map((p) => p[0]));
  await expect(host).toBeVisible();
  // Protocolo v2: el tablero sigue con una sola slide (ampliar no crea otra)…
  const lg = canal.enviados.filter((e) => e.evento === "lg").map((e) => e.payload as { k: string; orden?: string[]; visual?: { rev: number } | null });
  expect(lg.filter((m) => m.orden).every((m) => m.orden!.length <= 1)).toBe(true);
  expect(artistas).toEqual(0);
  expect(errores).toEqual([]);
  // …y el mundo viaja a los celulares en su propio mensaje numerado («visual»).
  await expect
    .poll(() =>
      canal.enviados.some(
        (m) => m.evento === "lg" && (m.payload as { k: string; visual?: { rev: number } | null }).k === "visual" && (m.payload as { visual?: { rev: number } | null }).visual?.rev === pasos.length,
      ),
    )
    .toBe(true);
});
