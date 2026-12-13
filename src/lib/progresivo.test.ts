import assert from "node:assert/strict";
import { test } from "node:test";
import { cortesDeSentencia, dibujaAlgo, prefijoEjecutable } from "./progresivo.ts";
import { RICA_SIMULADA } from "./simulado.ts";

/** Todo <script> del fragmento tiene que compilar (sin ejecutarlo). */
function compila(html: string) {
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const js = m[1].replace(/^\s*import\b[^;\n]*;?/gm, "");
    new Function(`return async function(){${js}\n}`);
  }
}

test("cada prefijo de la slide de prueba es ejecutable y crece", () => {
  let previas = 0;
  let conDibujo = 0;
  for (let i = 1; i <= RICA_SIMULADA.length; i++) {
    const p = prefijoEjecutable(RICA_SIMULADA.slice(0, i));
    if (!p) continue;
    conDibujo++;
    assert.doesNotThrow(() => compila(p.html), `prefijo ${i} no compila:\n${p.html}`);
    assert.ok(p.sentencias >= previas, `las sentencias bajaron en ${i}`);
    assert.ok(!/<script\b[^>]*>(?![\s\S]*<\/script>)/i.test(p.html), "quedó un script abierto");
    previas = p.sentencias;
  }
  assert.ok(conDibujo > RICA_SIMULADA.length / 2, "casi ningún prefijo dibuja");
  assert.ok(previas >= 15, `pocas sentencias detectadas: ${previas}`);
});

test("solo imports todavía no dibuja", () => {
  assert.equal(prefijoEjecutable(`<script type="module">\nimport * as THREE from 'three';\nimport * as LG from 'lg-kit';\nLG.titulo('Hol`), null);
});

test("la primera sentencia útil ya dibuja (el título)", () => {
  const p = prefijoEjecutable(
    "```html\n<script type=\"module\">\nimport * as LG from 'lg-kit';\nLG.titulo('Bypass', 'cómo funciona');\nconst esc = LG.escena3d({ zona: 'dere",
  );
  assert.ok(p);
  assert.match(p.html, /LG\.titulo\('Bypass', 'cómo funciona'\);\n<\/script>$/);
  assert.ok(!p.html.includes("escena3d"));
});

test("no corta dentro de cadenas, plantillas, comentarios ni bloques", () => {
  const js = [
    "const a = 'x;y';",
    "const b = `uno ${[1, 2].map((n) => { return n; }).join(';')} dos;`;",
    "// comentario; con punto y coma",
    "/* otro; */",
    "function f() {",
    "  g(); h();",
    "}",
    "esc.cada((t) => {",
    "  m.rotation.y = t;",
    "});",
    "for (let i = 0; i < 3; i++) { k(i); }",
    "",
  ].join("\n");
  for (const corte of cortesDeSentencia(js)) {
    assert.doesNotThrow(() => new Function(`return async function(){${js.slice(0, corte)}\n}`), js.slice(0, corte));
  }
  assert.equal(cortesDeSentencia(js).length, 5);
});

test("2D: el marcado sale sin estilos ni etiquetas a medio escribir", () => {
  const p = prefijoEjecutable('<style>.a{color:red}</style><div class="a">Antes</div><div cla');
  assert.equal(p?.html, '<style>.a{color:red}</style><div class="a">Antes</div>');
  assert.equal(prefijoEjecutable("<style>.a{color:r"), null);
  const q = prefijoEjecutable('<div class="a">Hola</div><style>.b{col');
  assert.equal(q?.html, '<div class="a">Hola</div>');
});

test("un prefijo que no compila retrocede al corte anterior", () => {
  // `x = c ? {a:1}\n` parece un corte, pero falta la otra rama del ternario.
  const p = prefijoEjecutable("<script type=\"module\">\nLG.titulo('T');\nconst x = c ? {a: 1}\n  : {b");
  assert.ok(p);
  assert.match(p.html, /LG\.titulo\('T'\);\n<\/script>$/);
});

test("un título con notas y la escena vacía todavía no cuentan como dibujo", () => {
  const soloTitulo = "<script type=\"module\">\nLG.titulo('Hola');\nLG.nota('x');\nconst esc = LG.escena3d({});\n</script>";
  assert.equal(dibujaAlgo(soloTitulo), false);
  assert.equal(dibujaAlgo('<style>.a{color:red}</style><div class="a"></div>'), false);
});

test("una pieza, una lista del kit o marcado con texto sí cuentan", () => {
  assert.ok(dibujaAlgo("<script>esc.agregar(LG.pieza('caja'));</script>"));
  assert.ok(dibujaAlgo("<script>LG.pasos(esc, ['a', 'b']);</script>"));
  assert.ok(dibujaAlgo("<div>Paso 1</div>"));
  const simulada = prefijoEjecutable(RICA_SIMULADA);
  assert.ok(simulada && dibujaAlgo(simulada.html));
});
