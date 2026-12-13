import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests unitarios: core (src/core) y funciones puras (tests/unit). Gestos y QR siguen con node:test.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["src/core/**/*.test.ts", "tests/unit/**/*.test.ts", "src/lib/rapido/**/*.test.ts"] },
});
