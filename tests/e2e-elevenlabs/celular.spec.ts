import { expect, test } from "@playwright/test";
import { juntarErrores, simularSupabase } from "../e2e/apoyo";
import { CAPTURAS, estadoFalso, modoFalso, salirEnVivo } from "./apoyo";

test("celular: ElevenLabs en vivo primero; si rechaza, cae al servidor por tramos y lo dice", async ({ page }) => {
  await simularSupabase(page);
  // El director no corta ideas en esta prueba (confianza baja): solo importa la voz.
  await page.route("**/api/decidir", (ruta) =>
    ruta.fulfill({ json: { lectura: { tema: "x", tipo: "concepto", accion: "mantener", titulo: "x", idea: "x", puntos: [], dato: null, visual_rico: false, visual_idea: null, confianza: 0.1 }, modelo: "e2e", ms: 5 } }),
  );
  const errores = juntarErrores(page);

  // 1. Anda: ElevenLabs en vivo en el celular.
  await modoFalso("normal");
  await salirEnVivo(page);
  await expect(page.getByText(/bypass coronario\./).first()).toBeVisible();
  await expect(page.getByText(/ElevenLabs en vivo · parcial/)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/6-celular-elevenlabs.png` });

  // 2. ElevenLabs rechaza (auth_error): pasa al servidor por tramos (batch de ElevenLabs).
  await modoFalso("auth");
  await page.reload();
  await salirEnVivo(page);
  await expect(page.getByText("ElevenLabs en vivo se cortó: usando transcripción del servidor")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Por servidor por tramos también llega el texto\./).first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${CAPTURAS}/7-celular-respaldo-servidor.png` });
  const falso = await estadoFalso();
  expect(falso.conexiones[0].enviados).toEqual(["auth_error"]);
  expect(falso.batch).toBeGreaterThan(0);
  expect(errores).toEqual([]);
});
