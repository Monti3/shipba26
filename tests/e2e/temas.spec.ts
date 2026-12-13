import { expect, test } from "@playwright/test";
import { crearSala, delEstudio, dictar, simularVoz } from "./apoyo";
import type { Mapa } from "../../src/core/dominio/visual";
const casos: [string, string, Mapa["relacion"], [string, Mapa["objetos"][number]["forma"], number?][]][] = [
  [
    "salud",
    "El corazón envía sangre a los pulmones y vuelve al corazón.",
    "ciclo",
    [
      ["Corazón", "corazon"],
      ["Pulmones", "pulmon"],
    ],
  ],
  [
    "finanzas",
    "Con el mismo presupuesto antes compraba 10 productos y ahora 6.",
    "magnitudes",
    [
      ["Antes", "tienda", 10],
      ["Ahora", "tienda", 6],
    ],
  ],
  [
    "tecnologia",
    "El navegador envía una petición al servidor que consulta la base.",
    "ruta",
    [
      ["Navegador", "persona"],
      ["Servidor", "servidor"],
      ["Base", "base"],
    ],
  ],
  [
    "habitos",
    "La señal dispara la rutina, llega la recompensa y se repite el ciclo.",
    "ciclo",
    [
      ["Señal", "reloj"],
      ["Rutina", "energia"],
      ["Recompensa", "objetivo"],
    ],
  ],
];
test("la misma sesión cambia de tema y el público recupera el último estado", async ({ page, context }) => {
  await simularVoz(page);
  // Realtime de mentira compartido: el celular le pide la foto al estudio de verdad (enlace v2).
  const sala = crearSala();
  await sala.conectar(page, "estudio");
  await page.route("**/api/decidir", async (r) => {
    const { nuevo } = r.request().postDataJSON();
    const [tema, idea, relacion, partes] = casos.find((c) => c[1] === nuevo)!;
    const mapa: Mapa = {
      relacion,
      foco: 1,
      unidad: tema === "finanzas" ? "unidades" : null,
      enlaces: [],
      objetos: partes.map(([nombre, forma, n]) => ({ nombre, forma, cantidad: n ?? null })),
    };
    await r.fulfill({
      json: {
        lectura: {
          tema,
          idea,
          accion: "nueva",
          titulo: tema,
          tipo: "concepto",
          puntos: [],
          dato: null,
          visual_rico: false,
          visual_idea: null,
          confianza: 0.91,
          visual: { accion: "mapa", valor: null, evidencia: nuevo, certeza: 0.99, mapa },
        },
      },
    });
  });
  await page.goto("/vivo?escena=1");
  const salir = page.getByRole("button", { name: "Salir en vivo" });
  await expect(salir).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByTestId("codigo-sala")).toHaveText(/^[A-Z]{5}$/);
  const codigo = (await page.getByTestId("codigo-sala").textContent())!;
  await salir.click();
  await expect(page.getByText("Empezá a hablar.")).toBeVisible();
  for (const [tema, texto, , partes] of casos) {
    await dictar(page, texto);
    const escena = page.getByTestId("escena-viva");
    for (const [nombre] of partes) await expect(escena).toContainText(nombre);
    if (process.env.CAPTURAS_LG) {
      await page.waitForTimeout(850);
      await escena.screenshot({ path: "/tmp/lg-" + tema + ".jpg" });
    }
  }
  // El mundo viaja numerado en «visual» y el último ya tiene el tema nuevo.
  await expect.poll(() => JSON.stringify(delEstudio(sala.de("estudio"), "visual").at(-1)?.visual ?? null)).toContain("Recompensa");
  // Un celular que entra tarde recupera el último estado (foto con el mundo).
  const otro = await context.newPage();
  await otro.setViewportSize({ width: 390, height: 844 });
  await sala.conectar(otro, "celular");
  await otro.goto(`/s/${codigo}`);
  await expect(otro.getByTestId("escena-viva")).toContainText("Rutina");
  if (process.env.CAPTURAS_LG) await otro.screenshot({ path: "/tmp/lg-movil.jpg" });
  await otro.close();
});
