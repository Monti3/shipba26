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
  rica: { estado: "no", html: null, version: 0 },
});

/** La foto completa que el estudio le manda al que entra tarde. */
const INSTANTANEA = {
  estado: { vivo: true, inicio: Date.now() - 60_000 },
  lienzo: {
    orden: ["s1", "s2"],
    actual: "s2",
    paleta: PALETA,
    slides: { s1: slide("s1", "Por qué se tapa una arteria"), s2: slide("s2", "Un puente para la sangre") },
  },
  reels: [{ id: "reel-1", titulo: "Por qué se tapa una arteria", url: "/fixtures/no-existe.mp4", duracionMs: 21_000, texto: "La grasa se acumula." }],
  sub: { final: "Entonces el cirujano arma", parcial: "un puente" },
};

test("celular: /s/<codigo> sin charla avisa que todavía no empezó", async ({ page }) => {
  const errores = juntarErrores(page);
  await simularSupabase(page);
  await page.goto("/s/qrstu");
  await expect(page.getByText("· QRSTU")).toBeVisible();
  await expect(page.getByText("La charla QRSTU todavía no empezó.")).toBeVisible();
  await expect(page.getByText("Sin señal")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Secciones" })).toBeVisible();
  expect(errores).toEqual([]);
});

test("celular: /s/<codigo> con la charla en vivo muestra tablero, subtítulos y reels", async ({ page }) => {
  const errores = juntarErrores(page);
  const supabase = await simularSupabase(page, (evento, canal) =>
    evento === "hola" && canal === "charla:ABCDE" ? { event: "instantanea", payload: INSTANTANEA } : null,
  );
  await page.goto("/s/ABCDE");

  // Entra, saluda y recibe la foto de la charla.
  await expect(page.locator("header").getByText("En vivo")).toBeVisible();
  expect(supabase.enviados).toContainEqual({ canal: "charla:ABCDE", evento: "hola", payload: {} });

  // Tablero: la slide actual, dibujada en su iframe aislado.
  const actual = page.frameLocator('iframe[title="Un puente para la sangre"]');
  await expect(actual.getByText("Un puente para la sangre")).toBeVisible();
  await expect(page.getByText("Entonces el cirujano arma")).toBeVisible();
  await expect(page.getByText("un puente", { exact: true })).toBeVisible();

  // Todo entra en el ancho del teléfono: nada de scroll horizontal.
  const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(desborde).toBeLessThanOrEqual(0);

  // Volver a una slide anterior y regresar al vivo.
  await page.getByRole("button", { name: /Por qué se tapa una arteria/ }).tap();
  await expect(page.frameLocator('iframe[title="Por qué se tapa una arteria"]').getByText("Por qué se tapa una arteria")).toBeVisible();
  await page.getByRole("button", { name: "Volver al vivo" }).tap();
  await expect(actual.getByText("Un puente para la sangre")).toBeVisible();

  // Reels
  await page.getByRole("button", { name: /Reels · 1/ }).tap();
  await expect(page.getByText("21 s · cortado en vivo")).toBeVisible();

  expect(errores).toEqual([]);
});
