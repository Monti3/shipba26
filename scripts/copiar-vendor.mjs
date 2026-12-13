// Copia three.js (módulos ES) a public/vendor para que el iframe de cada slide
// lo cargue sin red externa. Corre solo en postinstall.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const three = join(raiz, "node_modules", "three");
const destino = join(raiz, "public", "vendor", "three");

if (!existsSync(three)) {
  console.warn("[vendor] three no está instalado; salteo la copia");
  process.exit(0);
}
mkdirSync(join(destino, "addons"), { recursive: true });
for (const f of ["three.module.js", "three.core.js"]) {
  cpSync(join(three, "build", f), join(destino, f));
}
// Addons enteros (controls, renderers, geometries, utils...) por si la IA los usa.
cpSync(join(three, "examples", "jsm"), join(destino, "addons"), { recursive: true });
console.log("[vendor] three.js copiado a public/vendor/three");
