import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Límites del core (docs/arquitectura.md): el dominio, el store y la sesión son puros.
  // Solo src/core/adaptadores y src/core/react.ts pueden tocar React, el navegador o src/lib.
  {
    files: ["src/core/**/*.ts"],
    ignores: ["src/core/adaptadores/**", "src/core/react.ts", "src/core/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "next", "next/*", "@supabase/*"], message: "El core no depende de React, Next ni Supabase: usá un puerto y un adaptador." },
            { group: ["@/lib/*", "@/components/*", "@/app/*", "**/adaptadores", "**/adaptadores/*"], message: "El core no importa código de afuera: los adaptadores lo envuelven." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/core/dominio/**/*.ts"],
    ignores: ["src/core/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "next", "next/*", "@supabase/*", "@/lib/*", "@/components/*", "@/app/*"], message: "El dominio es puro: solo Zod y otros archivos del dominio." },
            { group: ["../sesion", "../sesion/*", "../publico", "../publico/*", "../store", "../puertos", "../adaptadores", "../adaptadores/*"], message: "El dominio no conoce las capas de arriba." },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "public/vendor/**",
    "next-env.d.ts",
    "public/mediapipe/**",
    "public/vendor/**",
    "public/kit/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
