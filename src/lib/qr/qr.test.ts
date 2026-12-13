/**
 * Prueba de lectura: dibuja el QR en píxeles, lo degrada como lo vería un celular
 * desde el fondo del auditorio (chico, borroso, proyector lavado, ruido) y lo decodifica con jsQR.
 *
 *   node --test src/lib/qr/qr.test.ts
 *   COMPARAR=1 node --test src/lib/qr/qr.test.ts   (tabla M / Q / H: lado mínimo legible)
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import jsQRmod from "jsqr";
import { geometriaQr, medidasIsotipo, normalizarCodigo, origenLocal, urlCharla, urlCorta, ZONA_SILENCIOSA, type GeometriaQr, type NivelQr } from "./qr.ts";

type Decodificador = (d: Uint8ClampedArray, w: number, h: number, o?: { inversionAttempts?: "dontInvert" | "attemptBoth" }) => { data: string } | null;
const jsQR = ((jsQRmod as unknown as { default?: Decodificador }).default ?? jsQRmod) as unknown as Decodificador;

type Gris = { px: number; v: Float32Array };

/** Dibujo nítido en grises (0 negro, 1 blanco), con el isotipo aproximado por luminancia. */
function dibujar(g: GeometriaQr, px: number): Gris {
  const v = new Float32Array(px * px);
  const iso = g.isotipo && medidasIsotipo(g.isotipo);
  const S = 3; // supermuestreo
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      let suma = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = ((x + (sx + 0.5) / S) / px) * g.lado;
          const w = ((y + (sy + 0.5) / S) / px) * g.lado;
          let l = g.oscuro(Math.floor(u) - ZONA_SILENCIOSA, Math.floor(w) - ZONA_SILENCIOSA) ? 0.02 : 1;
          if (iso) {
            const r = Math.hypot(u - iso.cx, w - iso.cy);
            if (r < iso.nucleo) l = 0.92; // núcleo blanco
            else if (r < iso.disco) l = Math.abs(r - iso.anillo) < iso.trazo / 2 ? 0.5 : 0.02; // anillo punteado ≈ gris
          }
          suma += l;
        }
      }
      v[y * px + x] = suma / (S * S);
    }
  }
  return { px, v };
}

/** Reducción por promedio de área: lo que hace el sensor cuando el QR ocupa pocos píxeles. */
function reducir(a: Gris, px: number): Gris {
  const v = new Float32Array(px * px);
  const k = a.px / px;
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      let s = 0;
      let c = 0;
      for (let j = Math.floor(y * k); j < Math.min(a.px, Math.ceil((y + 1) * k)); j++) {
        for (let i = Math.floor(x * k); i < Math.min(a.px, Math.ceil((x + 1) * k)); i++) {
          s += a.v[j * a.px + i];
          c++;
        }
      }
      v[y * px + x] = s / c;
    }
  }
  return { px, v };
}

/** Desenfoque gaussiano separable. */
function desenfocar(a: Gris, sigma: number): Gris {
  if (sigma <= 0) return a;
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const total = k.reduce((s, x) => s + x, 0);
  const pasada = (src: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < a.px; y++) {
      for (let x = 0; x < a.px; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) {
          const xx = Math.min(a.px - 1, Math.max(0, x + i * dx));
          const yy = Math.min(a.px - 1, Math.max(0, y + i * dy));
          s += src[yy * a.px + xx] * k[i + r];
        }
        out[y * a.px + x] = s / total;
      }
    }
    return out;
  };
  return { px: a.px, v: pasada(pasada(a.v, 1, 0), 0, 1) };
}

/** Proyector lavado: el negro sube, el blanco baja, y se suma ruido del sensor. */
function lavar(a: Gris, negro: number, blanco: number, ruido: number, semilla = 7): Gris {
  let s = semilla;
  const azar = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 2;
  return { px: a.px, v: a.v.map((l) => negro + l * (blanco - negro) + azar() * ruido) };
}

/** Lo pone en un cuadro más grande con fondo oscuro (la sala), como en una foto real. */
function leer(a: Gris, fondo = 0.06): string | null {
  const margen = Math.round(a.px * 0.25);
  const lado = a.px + margen * 2;
  const rgba = new Uint8ClampedArray(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const dentro = x >= margen && y >= margen && x < margen + a.px && y < margen + a.px;
      const l = Math.round(255 * Math.min(1, Math.max(0, dentro ? a.v[(y - margen) * a.px + (x - margen)] : fondo)));
      const i = (y * lado + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = l;
      rgba[i + 3] = 255;
    }
  }
  return jsQR(rgba, lado, lado, { inversionAttempts: "dontInvert" })?.data ?? null;
}

const ORIGENES = ["https://liveguide-seven.vercel.app", "https://liveguide.app", "http://192.168.0.42:3000"];
const CODIGOS = ["KQXTR", "ABCDE", "ZZZZZ", "MWHNP", "VUTSR", "GJKMN"];
const NITIDO = 1230; // 30 px por módulo en la versión 4

test("códigos y URLs", () => {
  assert.equal(normalizarCodigo(" kqxtr "), "KQXTR");
  assert.equal(normalizarCodigo("KQXT"), null);
  assert.equal(normalizarCodigo("KQXTI"), null); // I, L y O no existen en el alfabeto
  assert.equal(normalizarCodigo(undefined), null);
  assert.equal(urlCharla("KQXTR", "https://liveguide.app/"), "https://liveguide.app/s/KQXTR");
  assert.equal(urlCorta("https://www.liveguide.app/s/KQXTR"), "liveguide.app/s/KQXTR");
  assert.equal(origenLocal("http://localhost:3000"), true);
  assert.equal(origenLocal("https://liveguide.app"), false);
});

test("geometría: Q, zona silenciosa de 4 e isotipo ≤ 5 % del área", () => {
  for (const origen of ORIGENES) {
    const g = geometriaQr(urlCharla("KQXTR", origen));
    assert.equal(g.nivel, "Q");
    assert.equal(g.lado, g.modulos + 8);
    assert.ok(g.modulos <= 33, `versión ${g.version}: demasiados módulos para proyectar`);
    assert.ok(g.isotipo);
    assert.ok(g.isotipo.lado ** 2 / g.modulos ** 2 <= 0.05);
  }
});

test("lee nítido, con y sin isotipo", () => {
  for (const origen of ORIGENES) {
    for (const codigo of CODIGOS) {
      const url = urlCharla(codigo, origen);
      assert.equal(leer(dibujar(geometriaQr(url), 600)), url);
      assert.equal(leer(dibujar(geometriaQr(url, { isotipo: false }), 600)), url);
    }
  }
});

test("lee chico: 3 px por módulo (fondo de la sala)", () => {
  for (const origen of ORIGENES) {
    for (const codigo of CODIGOS) {
      const url = urlCharla(codigo, origen);
      const g = geometriaQr(url);
      assert.equal(leer(reducir(dibujar(g, NITIDO), g.lado * 3)), url, `${url} a ${g.lado * 3}px`);
    }
  }
});

test("lee chico, desenfocado y con proyector lavado", () => {
  for (const origen of ORIGENES) {
    for (const codigo of CODIGOS) {
      const url = urlCharla(codigo, origen);
      const g = geometriaQr(url);
      // 4 px por módulo, desenfoque de 1 px, negro al 40 %, blanco al 85 %, ruido ±5 %
      const foto = lavar(desenfocar(reducir(dibujar(g, NITIDO), g.lado * 4), 1), 0.4, 0.85, 0.05);
      assert.equal(leer(foto, 0.3), url, url);
    }
  }
});

test("lee con la sala iluminada: contraste del 35 %", () => {
  for (const codigo of CODIGOS) {
    const url = urlCharla(codigo, ORIGENES[0]);
    const g = geometriaQr(url);
    // negro al 50 %, blanco al 85 %. Con menos contraste jsQR empieza a fallar: para eso está el código en letras.
    assert.equal(leer(lavar(desenfocar(reducir(dibujar(g, NITIDO), g.lado * 6), 1), 0.5, 0.85, 0.03), 0.5), url, url);
  }
});

test("comparación M / Q / H", { skip: !process.env.COMPARAR }, () => {
  const variantes: { nombre: string; nivel: NivelQr; isotipo: boolean }[] = [
    { nombre: "M sin isotipo", nivel: "M", isotipo: false },
    { nombre: "Q sin isotipo", nivel: "Q", isotipo: false },
    { nombre: "Q con isotipo", nivel: "Q", isotipo: true },
    { nombre: "H con isotipo", nivel: "H", isotipo: true },
  ];
  for (const v of variantes) {
    const minimos: number[] = [];
    let modulos = 0;
    for (const codigo of CODIGOS) {
      const url = urlCharla(codigo, ORIGENES[0]);
      const g = geometriaQr(url, v);
      modulos = g.modulos;
      const nitido = dibujar(g, g.lado * 30);
      let minimo = Infinity;
      for (let px = 60; px <= 260; px += 4) {
        const ok = [1, 2, 3].every((s) => leer(lavar(desenfocar(reducir(nitido, px), 0.6), 0.3, 0.9, 0.04, s), 0.2) === url);
        if (ok) {
          minimo = px;
          break;
        }
      }
      minimos.push(minimo);
    }
    console.log(`${v.nombre.padEnd(14)} ${modulos} módulos · lado mínimo legible (px): ${minimos.join(" ")} · peor ${Math.max(...minimos)}`);
  }
});
