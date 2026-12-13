import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Mapa } from "../../src/core/dominio/visual";
import { simularSupabase } from "./apoyo";

/**
 * Ensayos de §4 sobre el laboratorio real (stores, director, canal y escenario reales) con un
 * director SIMULADO y determinista en el borde HTTP. Esto valida el recorrido de datos y el
 * dibujo; NO valida la selección semántica de un modelo real (eso queda para la corrida con claves).
 *
 * CAPTURAS_V2=<carpeta> guarda capturas (deviceScaleFactor 2) y el JSON de la comparación A/B.
 */
const CAPTURAS = process.env.CAPTURAS_V2 ?? "";
test.use({
  reducedMotion: CAPTURAS ? "no-preference" : "reduce",
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: CAPTURAS ? 2 : 1,
});

type Lectura = Record<string, unknown>;
type Paso = { frase: string; lectura: (escena: boolean) => Lectura };

const lec = (tema: string, titulo: string, accion: string, extra: Partial<Lectura> = {}): Lectura => ({
  tema,
  tipo: "concepto",
  accion,
  titulo,
  idea: titulo,
  puntos: [],
  dato: null,
  visual_rico: false,
  visual_idea: null,
  confianza: 0.88,
  cambio: null,
  ...extra,
});
const mapa = (relacion: Mapa["relacion"], objetos: [string, Mapa["objetos"][number]["forma"], number?][], unidad: string | null = null, foco: number | null = null): Mapa => ({
  relacion,
  foco,
  unidad,
  enlaces: [],
  objetos: objetos.map(([nombre, forma, n]) => ({ nombre, forma, cantidad: n ?? null })),
});
const vis = (escena: boolean, accion: string, evidencia: string, valor: number | null = null, m: Mapa | null = null) =>
  escena ? { visual: { accion, evidencia, valor, certeza: 0.95, mapa: m } } : {};

const GUIONES: Record<string, Paso[]> = {
  salud: [
    { frase: "El corazón bombea la sangre hacia los pulmones.", lectura: (e) => lec("Circulación", "Del corazón a los pulmones", "nueva", vis(e, "mapa", "hacia los pulmones", null, mapa("ruta", [["Corazón", "corazon"], ["Pulmones", "pulmon"]]))) },
    { frase: "Allí se oxigena y vuelve al corazón.", lectura: (e) => lec("Circulación", "Del corazón a los pulmones", "ampliar", { puntos: ["Se oxigena y vuelve"], ...vis(e, "mapa", "vuelve al corazon", null, mapa("ciclo", [["Corazón", "corazon"], ["Pulmones", "pulmon"]])) }) },
  ],
  finanzas: [
    { frase: "Antes con el mismo sueldo compraba diez productos y ahora seis.", lectura: (e) => lec("Poder de compra", "Menos con lo mismo", "nueva", { dato: { valor: "6", etiqueta: "productos" }, ...vis(e, "mapa", "ahora seis", null, mapa("magnitudes", [["Antes", "tienda", 10], ["Ahora", "tienda", 6]], "productos", 1)) }) },
    { frase: "Perdón, me corrijo: ahora son ocho.", lectura: (e) => lec("Poder de compra", "Menos con lo mismo", "ampliar", { dato: { valor: "8", etiqueta: "productos" }, ...vis(e, "mapa", "ahora son ocho", null, mapa("magnitudes", [["Antes", "tienda", 10], ["Ahora", "tienda", 8]], "productos", 1)) }) },
  ],
  tecnologia: [
    { frase: "El navegador le pide datos al servidor y el servidor consulta la base.", lectura: (e) => lec("Web", "Un pedido web", "nueva", { tipo: "proceso", ...vis(e, "mapa", "consulta la base", null, mapa("ruta", [["Navegador", "persona"], ["Servidor", "servidor"], ["Base", "base"]])) }) },
    { frase: "Ese pedido viaja por internet en milisegundos.", lectura: () => lec("Web", "Un pedido web", "seguir", { tipo: "proceso" }) },
    { frase: "Adentro del servidor hay un chip, y su transistor abre el canal.", lectura: (e) => lec("Web", "El transistor", "nueva", { tipo: "mecanismo", cambio: "idea", ...vis(e, "abrir", "abre el canal") }) },
  ],
  autoayuda: [
    { frase: "Primero aparece una señal, después la rutina y al final la recompensa.", lectura: (e) => lec("Hábitos", "Cómo se arma un hábito", "nueva", vis(e, "mapa", "al final la recompensa", null, mapa("ruta", [["Señal", "reloj"], ["Rutina", "energia"], ["Recompensa", "objetivo"]]))) },
    { frase: "Y esa recompensa refuerza la señal, así se repite el ciclo.", lectura: (e) => lec("Hábitos", "Cómo se arma un hábito", "ampliar", vis(e, "mapa", "se repite el ciclo", null, mapa("ciclo", [["Señal", "reloj"], ["Rutina", "energia"], ["Recompensa", "objetivo"]]))) },
  ],
  chip: [
    { frase: "Imaginá una persona de referencia.", lectura: (e) => lec("Chip", "Escala humana", "nueva", vis(e, "humano", "una persona de referencia")) },
    { frase: "Ahora nos achicamos mil veces.", lectura: (e) => lec("Chip", "Escala humana", "ampliar", vis(e, "reducir", "nos achicamos mil veces", 1000)) },
    { frase: "Llegamos al encapsulado del chip.", lectura: (e) => lec("Chip", "El encapsulado", "nueva", { cambio: "pagina", ...vis(e, "tapa", "al encapsulado") }) },
    { frase: "Debajo está el silicio puro.", lectura: (e) => lec("Chip", "El encapsulado", "ampliar", vis(e, "suelo", "el silicio puro")) },
    { frase: "Encima corren diez capas de pistas de cobre.", lectura: (e) => lec("Chip", "Pistas", "ampliar", vis(e, "capas", "diez capas de pistas", 10)) },
    { frase: "Perdón, son cuatro capas, no diez.", lectura: (e) => lec("Chip", "Pistas", "ampliar", vis(e, "capas", "son cuatro capas", 4)) },
    { frase: "Y abajo de todo, el canal del transistor está abierto.", lectura: (e) => lec("Chip", "Pistas", "ampliar", vis(e, "abrir", "esta abierto")) },
  ],
  mecanica: [
    { frase: "Este aparato tiene un disco que mueve una biela y un pistón.", lectura: (e) => lec("Mecánica", "Disco y biela", "nueva", { tipo: "mecanismo", ...vis(e, "mecanismo", "mueve una biela") }) },
    { frase: "Ahora invertí el giro.", lectura: (e) => lec("Mecánica", "Disco y biela", "ampliar", { tipo: "mecanismo", ...vis(e, "invertir", "inverti el giro") }) },
    { frase: "Hablemos de otra cosa: el engranaje le pasa la fuerza a la cadena y la cadena a la rueda.", lectura: (e) => lec("Bicicleta", "Transmisión", "nueva", { tipo: "proceso", cambio: "tema", ...vis(e, "mapa", "la cadena a la rueda", null, mapa("ruta", [["Engranaje", "energia"], ["Cadena", "paquete"], ["Rueda", "objetivo"]])) }) },
  ],
};

async function preparar(page: Page, guion: Paso[]) {
  const pedidos: { nuevo: string; ventana: string; escena: boolean }[] = [];
  let artista = 0;
  await page.route("**/api/proveedores", (r) =>
    r.fulfill({ json: { gpt: { disponible: false, director: "x" }, claude: { disponible: true, director: "simulado-e2e", artista: "simulado-e2e" }, voz: { servidor: false } } }),
  );
  await page.route("**/api/calentar**", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/artista", (r) => {
    artista++;
    return r.abort();
  });
  await page.route("**/api/decidir", async (r) => {
    const p = r.request().postDataJSON() as { nuevo: string; ventana: string; escena?: unknown };
    const escena = Boolean(p.escena);
    pedidos.push({ nuevo: p.nuevo, ventana: p.ventana, escena });
    // El modelo solo ve el prefijo emitido: la respuesta sale de la ÚLTIMA frase de lo nuevo.
    const paso = [...guion].reverse().find((x) => p.nuevo.includes(x.frase));
    await new Promise((ok) => setTimeout(ok, 120));
    await r.fulfill({ json: { lectura: paso ? paso.lectura(escena) : lec("—", "—", "seguir"), proveedor: "simulado-e2e", modelo: "determinista", ms: 120 } });
  });
  const supa = await simularSupabase(page);
  return { pedidos, artista: () => artista, supa };
}

async function cargarReplay(page: Page, guion: Paso[], nombre: string) {
  const segmentos = guion.map((p, i) => ({ id: `f${i}`, sessionId: nombre, startMs: i * 3200, endMs: i * 3200 + 2600, text: p.frase, final: true }));
  await page.getByRole("button", { name: /Herramientas/ }).click();
  await page.getByRole("radio", { name: "JSON" }).click();
  await page
    .locator('input[type="file"][accept*="json"]')
    .setInputFiles({ name: `${nombre}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ segmentos })) });
  await page.getByRole("button", { name: /Cerrar la mesa/ }).click();
}

const captura = async (page: Page, nombre: string) => {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(CAPTURAS, `${nombre}.png`) });
};

for (const [nombre, guion] of Object.entries(GUIONES)) {
  test(`ensayo ${nombre}: replay con director simulado sobre el laboratorio real`, async ({ page }) => {
    test.setTimeout(120_000);
    const red = await preparar(page, guion);
    // Se registra cada estado del escenario desde el arranque: los planos pasan rápido.
    await page.addInitScript(() => {
      const w = window as unknown as { __planos: string[] };
      w.__planos = [];
      const anotar = () => {
        const el = document.querySelector('[data-testid="escena-viva"]') as HTMLElement | null;
        const v = el ? `${el.dataset.plano}|${el.textContent ?? ""}` : "";
        if (v && w.__planos.at(-1) !== v) w.__planos.push(v);
      };
      addEventListener("DOMContentLoaded", () =>
        new MutationObserver(anotar).observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true }),
      );
    });
    await page.goto("/vivo?motor=v2&ensayo=1");
    await cargarReplay(page, guion, nombre);
    await page.getByRole("button", { name: `Reproducir ${nombre}.json` }).click();
    const escena = page.getByTestId("escena-viva");

    if (nombre === "salud") {
      await expect(escena).toContainText("Pulmones", { timeout: 15_000 });
      await expect(escena).toHaveAttribute("data-plano", "mapa");
      await expect(page.getByTestId("escena-visible")).toHaveText("mapa · ciclo", { timeout: 15_000 });
      await expect(escena).not.toContainText(/diagn|tratamiento/i);
    }
    if (nombre === "finanzas") {
      await expect(escena).toContainText("6 productos", { timeout: 15_000 });
      await captura(page, "finanzas-10-6");
      await expect(escena).toContainText("8 productos", { timeout: 15_000 });
      await expect(escena).toContainText("10 productos");
      await expect(escena).not.toContainText("6 productos");
    }
    if (nombre === "tecnologia") {
      await expect(escena).toContainText("Servidor", { timeout: 15_000 });
      await captura(page, "tecnologia-ruta");
      await expect(page.getByTestId("escena-visible")).toHaveText(/^canal/, { timeout: 20_000 });
    }
    if (nombre === "autoayuda") {
      await expect(page.getByTestId("escena-visible")).toHaveText("mapa · ruta", { timeout: 15_000 });
      await captura(page, "autoayuda-secuencia");
      await expect(page.getByTestId("escena-visible")).toHaveText("mapa · ciclo", { timeout: 15_000 });
    }
    if (nombre === "chip") {
      await expect(escena).toHaveAttribute("data-plano", "humano", { timeout: 15_000 });
      const canvas = escena.locator("canvas").first();
      await canvas.evaluate((el) => el.setAttribute("data-original", "si"));
      await expect(escena).toHaveAttribute("data-plano", /reducir|tapa/, { timeout: 15_000 });
      await captura(page, "chip-reducir");
      // Cerrar y reabrir la mesa no desmonta el canvas.
      await page.getByRole("button", { name: /Herramientas/ }).click();
      await page.getByRole("button", { name: /Cerrar la mesa/ }).click();
      await expect(escena).toHaveAttribute("data-plano", "canal", { timeout: 30_000 });
      const planos = await page.evaluate(() => (window as unknown as { __planos: string[] }).__planos);
      const orden = [...new Set(planos.map((x) => x.split("|")[0]))];
      expect(orden).toEqual(["humano", "reducir", "tapa", "suelo", "capas", "canal"]);
      expect(planos.some((x) => x.startsWith("capas|") && x.includes("10 niveles"))).toBe(true);
      expect(planos.filter((x) => x.startsWith("capas|")).at(-1)).toContain("4 niveles");
      await expect(canvas).toHaveAttribute("data-original", "si");
      await expect(page.getByTestId("paginas")).toHaveText("1");
    }
    if (nombre === "mecanica") {
      await expect(escena).toHaveAttribute("data-plano", "mecanismo", { timeout: 15_000 });
      await captura(page, "mecanica-biela");
      await expect(escena).toHaveAttribute("data-plano", "mapa", { timeout: 20_000 });
      await expect(escena).toContainText("Cadena");
    }
    await expect(page.getByTestId("estado-fuente")).toHaveText(/terminada/, { timeout: 30_000 });
    await captura(page, `${nombre}-final`);
    expect(red.supa.enviados).toHaveLength(0);
    expect(red.supa.subidas).toHaveLength(0);
    // V2 nunca llama al artista cuando una receta local cubre la intención.
    expect(red.artista()).toBe(0);
    // El modelo solo ve el prefijo emitido: el primer pedido nunca trae la última frase del guion,
    // y lo que ve cada pedido crece en orden.
    expect(red.pedidos[0].ventana).not.toContain(guion.at(-1)!.frase);
    const vistas = red.pedidos.map((p) => guion.filter((x) => p.ventana.includes(x.frase)).length);
    expect(vistas).toEqual([...vistas].sort((a, b) => a - b));
  });
}

test("comparación A/B con director simulado: chip + finanzas, misma entrada, V1 y después V2", async ({ page }) => {
  test.setTimeout(180_000);
  const guion = [...GUIONES.chip, ...GUIONES.finanzas];
  const red = await preparar(page, guion);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/vivo?motor=v2&ensayo=1");
  await cargarReplay(page, guion, "ab");
  await page.getByRole("button", { name: "Reproducir ab.json" }).click();
  await expect(page.getByTestId("estado-fuente")).toHaveText(/terminada/, { timeout: 60_000 });
  await page.getByRole("button", { name: "Comparar con V1" }).click();
  await page.getByRole("button", { name: "Diagnóstico" }).click();
  await expect(page.getByTestId("estado-comparacion")).toContainText("lista", { timeout: 120_000 });
  await captura(page, "comparacion-ab");
  if (CAPTURAS) {
    const descarga = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar JSON" }).click();
    const datos = JSON.parse(readFileSync(await (await descarga).path(), "utf8"));
    writeFileSync(join(CAPTURAS, "comparacion-ab.json"), JSON.stringify({ ...datos, artistaV1: red.artista() }, null, 2));
  }
  await expect(page.getByTestId("tabla-diagnostico")).toContainText("B · V2");
  expect(red.supa.enviados).toHaveLength(0);
});

test("portada del ensayo: fuente, rango y reproductor precargado", async ({ page }) => {
  test.skip(!CAPTURAS, "solo para capturas");
  await preparar(page, []);
  await page.route(/youtube-nocookie\.com\/embed\//, (r) =>
    r.fulfill({ contentType: "text/html", body: '<body style="margin:0;background:#0b0b0b;color:#666;font:13px monospace;display:grid;place-items:center;height:100vh">reproductor (simulado en el sandbox)</body>' }),
  );
  await page.goto("/vivo?motor=v2&ensayo=1");
  await expect(page.getByRole("heading", { name: /Motor V2/ })).toBeVisible();
  await captura(page, "00-portada");
  await page.getByLabel("Link de la charla en YouTube").first().fill("https://youtu.be/HX1Sxg4avKI?t=72");
  await page.getByLabel("Fin (mm:ss, opcional)").first().fill("04:52");
  await captura(page, "01-rango-y-video");
  await page.getByRole("button", { name: /Herramientas/ }).click();
  await captura(page, "02-mesa-youtube");
});
