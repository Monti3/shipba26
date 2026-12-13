import { expect, test } from "@playwright/test";
import { juntarErrores, simularSupabase } from "./apoyo";

const PALETA = { fondo: "#05060a", texto: "#f3f6f8", acento: "#d4ff3a", acento2: "#2effb0" };
const slide = (id: string, titulo: string) => ({
  id,
  tema: "Bypass",
  tipo: "proceso",
  titulo,
  idea: "Se usa otra arteria para saltear el tramo tapado.",
  puntos: ["Arteria tapada", "Puente"],
  dato: null,
  versionBase: 1,
  rica: { estado: "no", version: 0, largo: 0 },
});
const sobre = () => ({ v: 2, e: "epoca-e2e", t: Date.now() });

/** La foto (protocolo v2) que el estudio le manda al que entra tarde. */
const foto = () => ({
  k: "foto",
  ...sobre(),
  n: 7,
  estado: { vivo: true, inicio: Date.now() - 60_000 },
  orden: ["s1", "s2"],
  actual: "s2",
  paleta: PALETA,
  slides: [slide("s1", "Por qué se tapa una arteria"), slide("s2", "Un puente para la sangre")],
  reels: [{ id: "reel-1", titulo: "Por qué se tapa una arteria", url: "/fixtures/no-existe.mp4", duracionMs: 21_000, texto: "La grasa se acumula." }],
  sub: { final: "Entonces el cirujano arma", parcial: "un puente" },
});

test("celular: /s/<codigo> sin charla espera tranquilo, sin errores crudos", async ({ page }) => {
  const errores = juntarErrores(page);
  const supabase = await simularSupabase(page);
  await page.goto("/s/qrstu");
  await expect(page.getByText("QRSTU")).toBeVisible();
  await expect(page.getByRole("heading", { name: "La charla empieza en un momento" })).toBeVisible();
  await expect(page.getByText("Esperando al speaker")).toBeVisible();
  // Sigue saludando: el estudio contesta apenas abre el canal.
  await expect.poll(() => supabase.enviados.filter((m) => m.evento === "lgp" && (m.payload as { k: string }).k === "hola").length, { timeout: 12_000 }).toBeGreaterThanOrEqual(2);
  expect(errores).toEqual([]);
});

test("celular: /s/<codigo> con la charla en vivo muestra escenario, navegación, subtítulos y reels", async ({ page }) => {
  const errores = juntarErrores(page);
  const supabase = await simularSupabase(page, (evento, canal) => {
    if (evento !== "lgp" || canal !== "charla:ABCDE") return null;
    return { event: "lg", payload: foto() };
  });
  await page.goto("/s/ABCDE");

  // Entra, saluda y recibe la foto de la charla.
  await expect(page.locator("header").getByText(/En vivo · \d\d:\d\d/)).toBeVisible();
  expect(supabase.enviados.find((m) => m.evento === "lgp")).toMatchObject({ canal: "charla:ABCDE", payload: { k: "hola", v: 2, desde: 0 } });
  await expect(page.locator("[data-senal]")).toHaveAttribute("data-senal", "conectado");

  // Escenario: la slide actual, dibujada en su iframe aislado, y la idea en texto.
  await expect(page.frameLocator('iframe[title="Un puente para la sangre"]').getByText("Un puente para la sangre")).toBeVisible();
  await expect(page.locator("[data-contador]")).toHaveText("2 / 2");
  await expect(page.getByText("Entonces el cirujano arma")).toBeVisible();
  await expect(page.getByText("un puente", { exact: true })).toBeVisible();

  // Todo entra en el ancho del teléfono: nada de scroll horizontal.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Anterior y volver al vivo.
  await page.getByRole("button", { name: "Slide anterior" }).tap();
  await expect(page.locator("[data-contador]")).toHaveText("1 / 2");
  await expect(page.frameLocator('iframe[title="Por qué se tapa una arteria"]').getByText("Por qué se tapa una arteria")).toBeVisible();
  await page.getByRole("button", { name: /Volver al vivo/ }).tap();
  await expect(page.locator("[data-contador]")).toHaveText("2 / 2");

  // Reels
  await page.getByRole("button", { name: /Reels, 1/ }).tap();
  await expect(page.getByText("Reels · 1")).toBeVisible();
  await page.getByRole("button", { name: /Volver al vivo/ }).tap();
  await expect(page.locator("[data-contador]")).toBeVisible();

  expect(errores).toEqual([]);
});
