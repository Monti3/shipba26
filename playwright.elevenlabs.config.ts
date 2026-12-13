import { defineConfig, devices } from "@playwright/test";

/**
 * E2E de ElevenLabs en vivo contra un ElevenLabs de mentira (scripts/elevenlabs-falso.mjs) que
 * habla el protocolo documentado: token de un solo uso, WebSocket de Scribe v2 Realtime y batch.
 * Puertos propios (3311 la app, 3312 el falso) para no chocar con otros servidores.
 * Uso: `pnpm build && pnpm test:e2e:elevenlabs`. Nada sale a internet ni gasta plata.
 */
const PUERTO = Number(process.env.E2E_EL_PORT ?? 3311);
const FALSO = Number(process.env.E2E_EL_FALSO ?? 3312);
const BASE = `http://localhost:${PUERTO}`;
const MEDIOS = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];

export default defineConfig({
  testDir: "tests/e2e-elevenlabs",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE, locale: "es-AR", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    {
      name: "escritorio",
      testIgnore: /celular/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, permissions: ["camera", "microphone"], launchOptions: { args: MEDIOS } },
    },
    {
      name: "celular",
      testMatch: /celular/,
      use: { ...devices["Pixel 7"], browserName: "chromium", permissions: ["camera", "microphone"], launchOptions: { args: MEDIOS } },
    },
  ],
  webServer: [
    {
      command: `node scripts/elevenlabs-falso.mjs`,
      url: `http://127.0.0.1:${FALSO}/__estado`,
      env: { FALSO_PUERTO: String(FALSO) },
      reuseExistingServer: false,
      timeout: 20_000,
    },
    {
      command: `pnpm exec next start -p ${PUERTO}`,
      url: BASE,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        LIVEGUIDE_SESSION_SECRET: "secreto-solo-para-e2e-no-usar-en-produccion-0123456789",
        OPENAI_API_KEY: "",
        ELEVENLABS_API_KEY: "clave-falsa-e2e",
        ELEVENLABS_API_URL: `http://127.0.0.1:${FALSO}`,
        ELEVENLABS_REALTIME_URL: `ws://127.0.0.1:${FALSO}/v1/speech-to-text/realtime`,
      },
    },
  ],
});
