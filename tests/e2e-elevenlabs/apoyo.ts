import type { Page } from "@playwright/test";

/** Control del ElevenLabs falso (scripts/elevenlabs-falso.mjs). */
export const FALSO = `http://127.0.0.1:${process.env.E2E_EL_FALSO ?? 3312}`;
export const CAPTURAS = process.env.E2E_EL_CAPTURAS ?? "test-results/elevenlabs";

export type ConexionFalsa = {
  query: Record<string, string>;
  muestras: number;
  pedazos: number;
  maxRms: number;
  previo: string | null;
  keyterms: string[] | null;
  errores: string[];
  enviados: string[];
  cerrada: number | null;
};
export type EstadoFalso = { modo: string; tokens: string[]; usados: string[]; conexiones: ConexionFalsa[]; batch: number; rechazos: string[] };

export async function modoFalso(modo: "normal" | "cortar" | "auth") {
  await fetch(`${FALSO}/__reset`, { method: "POST" });
  await fetch(`${FALSO}/__modo`, { method: "POST", body: JSON.stringify({ modo }) });
}

export const estadoFalso = async (): Promise<EstadoFalso> => (await fetch(`${FALSO}/__estado`)).json();

/** Del inicio a «en vivo» en el estudio. */
export async function salirEnVivo(page: Page) {
  await page.goto("/vivo");
  await prepararCamara(page);
  await page.getByRole("button", { name: "Salir en vivo" }).click();
}

/** Con el permiso ya dado, el estudio abre la cámara solo; si no, se toca «Permitir». */
export async function prepararCamara(page: Page) {
  const iniciar = page.getByRole("button", { name: "Salir en vivo" });
  const permitir = page.getByRole("button", { name: "Permitir cámara y micrófono" });
  await permitir.click({ timeout: 3000 }).catch(() => {});
  await iniciar.waitFor();
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes("Salir en vivo"));
    return b && !(b as HTMLButtonElement).disabled;
  });
}
