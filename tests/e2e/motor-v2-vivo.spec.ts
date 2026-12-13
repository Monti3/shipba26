import { expect, test } from "@playwright/test";
import { delEstudio, dictar, juntarErrores, simularSupabase, simularVoz } from "./apoyo";

/**
 * V2 EN VIVO (/vivo?motor=v2): el estudio de siempre con el motor V2 (escena viva + política de
 * Mateo + transición editorial). Sale en vivo, una frase cambia la escena, el mundo se emite al
 * público por el enlace v2, paginar NO corta reel y cambiar de tema sí. Director simulado en el borde.
 */
type Pedido = { nuevo: string; escena?: { v: number }; motor?: string };

function directorV2(nuevo: string) {
  const t = nuevo.toLowerCase();
  const base = { tema: "Mecánica", tipo: "mecanismo", titulo: "Biela y pistón", idea: nuevo, puntos: [], dato: null, visual_rico: true, visual_idea: nuevo, confianza: 0.95 };
  const visual = (accion: string, evidencia: string) => ({ accion, evidencia, valor: null, certeza: 0.99, mapa: null });
  if (t.includes("disco mueve la biela")) return { ...base, accion: "nueva", visual: visual("mecanismo", "el disco mueve la biela"), cambio: null };
  if (t.includes("sigue girando")) return { ...base, accion: "nueva", titulo: "Más biela", visual: null, cambio: "pagina" };
  if (t.includes("otra cosa"))
    return {
      ...base,
      tema: "Bicicleta",
      tipo: "proceso",
      titulo: "Transmisión",
      accion: "nueva",
      cambio: "tema",
      visual: {
        accion: "mapa",
        evidencia: "la cadena a la rueda",
        valor: null,
        certeza: 0.99,
        mapa: { relacion: "ruta", foco: 1, unidad: null, enlaces: [], objetos: [["Engranaje", "energia"], ["Cadena", "paquete"], ["Rueda", "objetivo"]].map(([nombre, forma]) => ({ nombre, forma, cantidad: null })) },
      },
    };
  return { ...base, accion: "seguir", visual: null, cambio: null };
}

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

test("V2 en vivo: sale en vivo, la frase cambia la escena, se emite al público y paginar no corta reel", async ({ page }) => {
  test.setTimeout(180_000);
  const errores = juntarErrores(page);
  await simularVoz(page);
  const canal = await simularSupabase(page);
  const pedidos: Pedido[] = [];
  let artistas = 0;
  await page.route("**/api/artista", (r) => {
    artistas++;
    return r.abort();
  });
  await page.route("**/api/decidir", async (r) => {
    const p = r.request().postDataJSON() as Pedido;
    pedidos.push(p);
    await r.fulfill({ json: { lectura: directorV2(p.nuevo), proveedor: "simulado-e2e", modelo: "determinista", ms: 5 } });
  });
  const lg = () => delEstudio(canal.enviados);
  const reelsEmitidos = () => lg().filter((m) => m.k === "reel").length;

  // Preparación: el selector marca V2 y se puede salir en vivo (no es el laboratorio).
  await page.goto("/vivo?motor=v2");
  await expect(page.getByRole("heading", { name: "Antes de salir en vivo" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Motor de la charla" }).getByRole("link", { name: "V2" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Ensayar con YouTube" })).toHaveAttribute("href", "/vivo?motor=v2&ensayo=1");
  const salir = page.getByRole("button", { name: "Salir en vivo" });
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await salir.click();
  await expect(page.getByText(/En vivo · \d\d:\d\d/).first()).toBeVisible();

  // Video suficiente para que el primer corte tenga reel.
  await page.waitForTimeout(5500);

  // 1) Una frase cambia la escena (mundo de Codex real) y el pedido viaja como V2.
  await dictar(page, "El disco mueve la biela y el pistón.");
  const escena = page.getByTestId("escena-viva");
  await expect(escena).toHaveAttribute("data-plano", "mecanismo", { timeout: 20_000 });
  expect(pedidos[0]).toMatchObject({ motor: "v2" });
  expect(pedidos[0].escena).toBeTruthy();

  // 2) Se emite al público por el enlace v2: el mundo en su mensaje numerado y la slide.
  await expect.poll(() => lg().some((m) => m.k === "visual" && m.visual?.plano === "mecanismo"), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => lg().some((m) => m.k === "slide" && m.orden?.length === 1), { timeout: 15_000 }).toBe(true);

  // 3) Paginar: slide nueva de la misma idea, sin cortar reel.
  await dictar(page, "Y sigue girando así, mirá cómo empuja.");
  await expect.poll(() => lg().some((m) => m.orden?.length === 2), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(4000);
  expect(reelsEmitidos()).toBe(0);
  expect(canal.subidas).toHaveLength(0);

  // 4) Cambio de tema: ahí sí se cierra la idea y sale el reel (control de que el corte anda).
  await dictar(page, "Hablemos de otra cosa: el engranaje le pasa la fuerza a la cadena y la cadena a la rueda.");
  await expect(escena).toContainText("Cadena", { timeout: 20_000 });
  await expect.poll(() => reelsEmitidos(), { timeout: 30_000 }).toBe(1);
  expect(canal.subidas.length).toBeGreaterThan(0);

  expect(artistas).toBe(0);
  expect(errores).toEqual([]);
});
