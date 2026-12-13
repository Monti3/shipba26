import { defineConfig, devices } from "@playwright/test";

/**
 * E2E de humo. Corre contra el build de producción (`next start`), con la guardia de /api
 * encendida de verdad (secreto de prueba) y sin claves de IA: ningún test gasta plata.
 * Local: `pnpm test:e2e` construye y levanta el servidor solo. CI: usa el build del paso anterior.
 */
const PUERTO = Number(process.env.E2E_PORT ?? 3187);
// E2E_BASE: correr contra un servidor que ya está levantado (no construye ni arranca nada).
const BASE = process.env.E2E_BASE ?? `http://localhost:${PUERTO}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: BASE,
    locale: "es-AR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "escritorio",
      testIgnore: /(publico|camara)\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        permissions: ["camera", "microphone"],
        launchOptions: {
          // Cámara y micrófono de mentira, sin cartel de permisos.
          args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
        },
      },
    },
    {
      // Cámara del celular: el test abre dos contextos (PC 1440 y Pixel 7) y los empareja por
      // WebRTC de verdad, con cámaras de mentira. Se entra por un subdominio de localhost
      // (contexto seguro, resuelve a esta máquina) para que el QR privado no avise «apunta a localhost».
      name: "camara",
      testMatch: /camara\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://liveguide.localhost:${PUERTO}`,
        launchOptions: {
          args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
        },
      },
    },
    {
      // Medidas, táctil y user-agent de iPhone sobre Chromium (el único navegador instalado).
      name: "iphone",
      testMatch: /publico\.spec\.ts/,
      use: { ...devices["iPhone 14"], browserName: "chromium" },
    },
  ],
  webServer: process.env.E2E_BASE ? undefined : {
    command: `${process.env.CI ? "" : "pnpm build && "}pnpm exec next start -p ${PUERTO}`,
    url: BASE,
    timeout: 180_000,
    // Nunca reusar: otro proceso en el mismo puerto puede ser otra copia del repo.
    reuseExistingServer: false,
    env: {
      LIVEGUIDE_SESSION_SECRET: "secreto-solo-para-e2e-no-usar-en-produccion-0123456789",
      // Vacías a propósito: aunque un test se olvide de simular la API, no hay modelo que cobrar.
      OPENAI_API_KEY: "",
      ELEVENLABS_API_KEY: "",
    },
  },
});
