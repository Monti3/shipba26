import { expect, test, type Page } from "@playwright/test";
import { juntarErrores, simularSupabase, simularVoz } from "./apoyo";

/**
 * Bug: al terminar una charla, volver al inicio y tocar «Dar una charla», volvía la charla
 * anterior. Causa: con `cacheComponents`, Next 16 no desmonta la ruta al navegar: la esconde con
 * <Activity> y conserva TODO su estado de React (fase «cierre», tablero, reels). Ver docs/datos.md.
 */
test("terminar → inicio → «Dar una charla» arranca limpio", async ({ page }) => {
  const errores = juntarErrores(page);
  await simularVoz(page);
  await simularSupabase(page);
  await page.route("**/api/decidir", (ruta) => ruta.fulfill({ status: 503, json: { error: "sin motor en e2e" } }));

  await page.goto("/");
  await page.getByRole("link", { name: "Dar una charla" }).first().click();
  await expect(page).toHaveURL(/\/vivo$/);
  const salir = await prepararCamara(page);
  const primerCodigo = await codigoDeSala(page);

  await salir.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/).first()).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Terminar" }).click();
  await page.getByRole("button", { name: /¿Terminar/ }).click();
  await expect(page.getByRole("heading", { name: "Tu charla terminó." })).toBeVisible();

  // Navegación de cliente (no recarga): es donde Next conserva la ruta anterior.
  await page.getByRole("link", { name: "Inicio" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("link", { name: "Dar una charla" }).first().click();
  await expect(page).toHaveURL(/\/vivo$/);

  // Arranca de cero: preparación, sin restos de la charla anterior y con otra sala.
  await expect(page.getByRole("heading", { name: "Antes de salir en vivo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tu charla terminó." })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Salir en vivo" })).toBeEnabled({ timeout: 20_000 });
  expect(await codigoDeSala(page)).not.toBe(primerCodigo);
  expect(await page.evaluate(() => localStorage.getItem("lg-charla-vivo"))).toBeNull();

  // Y «atrás» del navegador tampoco revive una charla muerta.
  await page.goBack();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Antes de salir en vivo" })).toBeVisible();
  expect(errores).toEqual([]);
});

/** Con el permiso ya dado la cámara se prende sola; si no, hay que tocar «Permitir». */
async function prepararCamara(page: Page) {
  const salir = page.getByRole("button", { name: "Salir en vivo" });
  const permitir = page.getByRole("button", { name: "Permitir cámara y micrófono" });
  await expect(salir.or(permitir).first()).toBeVisible();
  if (await permitir.isVisible()) await permitir.click();
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  return salir;
}

/** El código de la sala, como lo ve el speaker en la preparación. */
async function codigoDeSala(page: Page) {
  const codigo = page.getByTestId("codigo-sala").filter({ visible: true }).first();
  await expect(codigo).toHaveText(/^[A-Z]{5}$/);
  return codigo.innerText();
}
