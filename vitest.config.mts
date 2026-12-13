import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Tests unitarios del core (`pnpm test:unit`). Sin DOM: el core no lo necesita. */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["src/core/**/*.test.ts", "src/lib/rapido/**/*.test.ts"] },
});
