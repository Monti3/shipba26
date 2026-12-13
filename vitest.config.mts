import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests unitarios de funciones puras. Los de gestos (src/gestures) siguen con `pnpm test` (node:test).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
