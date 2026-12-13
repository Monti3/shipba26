#!/usr/bin/env node
// Lint para CI. Los errores que ya existían en los archivos de la lista de abajo se muestran
// como advertencias y no frenan el pipeline; cualquier error en otro archivo sí lo frena.
// Cuando se arregle un archivo, sacalo de la lista: así el lint solo puede mejorar.
import { spawnSync } from "node:child_process";
import { relative } from "node:path";

const DEUDA_CONOCIDA = new Set(["src/components/Prototipo.tsx"]);

const r = spawnSync("pnpm", ["exec", "eslint", "--format", "json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let archivos;
try {
  archivos = JSON.parse(r.stdout);
} catch {
  console.error(r.stdout, r.stderr);
  console.error("No pude leer la salida de ESLint.");
  process.exit(2);
}

const enCI = Boolean(process.env.GITHUB_ACTIONS);
const limpiar = (s) => String(s).split("\n")[0].replace(/%/g, "%25").replace(/\r/g, "");
let nuevos = 0;
let viejos = 0;
let avisos = 0;

for (const archivo of archivos) {
  const ruta = relative(process.cwd(), archivo.filePath).replace(/\\/g, "/");
  for (const m of archivo.messages) {
    const esError = m.severity === 2;
    const tolerado = esError && DEUDA_CONOCIDA.has(ruta);
    if (!esError) avisos++;
    else if (tolerado) viejos++;
    else nuevos++;
    const nivel = esError && !tolerado ? "error" : "warning";
    const texto = `${limpiar(m.message)} (${m.ruleId ?? "sin regla"})${tolerado ? " [deuda conocida]" : ""}`;
    if (enCI) console.log(`::${nivel} file=${ruta},line=${m.line ?? 1},col=${m.column ?? 1}::${texto}`);
    else console.log(`${nivel === "error" ? "✖" : "⚠"} ${ruta}:${m.line ?? 1}:${m.column ?? 1}  ${texto}`);
  }
}

console.log(`\nLint: ${nuevos} errores nuevos · ${viejos} de deuda conocida (no bloquean) · ${avisos} advertencias`);
process.exit(nuevos > 0 ? 1 : 0);
