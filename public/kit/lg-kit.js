// LiveGuide · kit de slides (corre dentro del iframe aislado de cada slide).
// Identidad «E · Cristal», paleta Ácido. La IA escribe ~40 líneas que usan estas
// piezas en vez de 400 desde cero: escenas ya iluminadas, materiales, partículas,
// etiquetas, interacción táctil y controles.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const raiz = () => document.getElementById("slide") ?? document.body;
const varCss = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** Paleta Ácido. «acento»/«acento2» salen del brief (por defecto lima y menta). */
export const ACIDO = {
  fondo: "#05060A",
  texto: "#F3F6F8",
  texto2: "#A3ACBA",
  texto3: "#6B7484",
  lima: "#D4FF3A",
  menta: "#2EFFB0",
  cian: "#00B2FF",
  hondo: "#062A4F",
  coral: "#FF4D6D",
};

/**
 * Los tonos fijos de la paleta (lima, menta, cian, hondo, texto2, texto3) se pueden pisar desde
 * el documento con `--kit-lima`, `--kit-menta`, `--kit-cian`, `--kit-hondo`, `--kit-texto2` y `--kit-texto3`. Opcional: sin esas variables
 * no cambia nada. Lo usa la demo monocroma del inicio para los sólidos y las luces 3D.
 */
export const colores = {
  get fondo() { return new THREE.Color(varCss("--fondo") || ACIDO.fondo); },
  get texto() { return new THREE.Color(varCss("--texto") || ACIDO.texto); },
  get acento() { return new THREE.Color(varCss("--acento") || ACIDO.lima); },
  get acento2() { return new THREE.Color(varCss("--acento2") || ACIDO.menta); },
  get lima() { return new THREE.Color(varCss("--kit-lima") || ACIDO.lima); },
  get menta() { return new THREE.Color(varCss("--kit-menta") || ACIDO.menta); },
  get cian() { return new THREE.Color(varCss("--kit-cian") || ACIDO.cian); },
  get hondo() { return new THREE.Color(varCss("--kit-hondo") || ACIDO.hondo); },
  get coral() { return new THREE.Color(ACIDO.coral); },
  get texto2() { return new THREE.Color(varCss("--kit-texto2") || ACIDO.texto2); },
  get texto3() { return new THREE.Color(varCss("--kit-texto3") || ACIDO.texto3); },
};

/** Acepta 'acento' | 'acento2' | 'lima' | 'menta' | 'cian' | 'hondo' | 'coral' | 'texto' | 'texto2' | 'fondo' | '#hex' | THREE.Color. */
export function color(c) {
  if (c instanceof THREE.Color) return c;
  if (typeof c === "string" && c in colores) return colores[c];
  if (typeof c === "string" && c.toLowerCase() in REALES) return new THREE.Color(REALES[c.toLowerCase()]);
  try { return new THREE.Color(c ?? colores.acento); } catch { return colores.acento; }
}
const css = (c) => "#" + color(c).getHexString();

export function avisar(tipo, detalle) {
  try { parent.postMessage({ lg: true, token: window.__lgToken, tipo, detalle }, "*"); } catch {}
}
export const listo = () => avisar("listo");

/* ---------------- estilos del kit (Ácido) ---------------- */
const estilo = document.createElement("style");
estilo.textContent = `
:root{--lg-lima:${ACIDO.lima};--lg-menta:${ACIDO.menta};--lg-cian:${ACIDO.cian};--lg-hondo:${ACIDO.hondo};--lg-coral:${ACIDO.coral};--lg-t2:${ACIDO.texto2};--lg-t3:${ACIDO.texto3};--lg-mono:"Martian Mono",ui-monospace,monospace;--lg-linea:color-mix(in srgb,var(--texto) 14%,transparent);--lg-ease:cubic-bezier(.2,.8,.2,1)}
.lg-titulo{position:absolute;left:72px;top:64px;max-width:430px;z-index:5;pointer-events:none}
.lg-titulo .lg-k{display:flex;align-items:center;gap:10px;font:400 12px/1.5 var(--lg-mono);letter-spacing:.16em;text-transform:uppercase;color:var(--lg-t3);margin-bottom:22px;opacity:0;animation:lgIn .6s forwards}
.lg-titulo .lg-k i{width:12px;height:12px;border-radius:50%;border:1.5px dashed var(--acento);animation:lgGira 6s linear infinite}
.lg-titulo h1{font-size:54px;line-height:1.02;font-weight:200;letter-spacing:-.035em;opacity:0;transform:translateY(16px);animation:lgIn .8s .08s var(--lg-ease) forwards;overflow-wrap:break-word}
.lg-titulo p{margin-top:20px;font-size:23px;line-height:1.35;font-weight:300;color:var(--lg-t2);opacity:0;transform:translateY(16px);animation:lgIn .7s .25s var(--lg-ease) forwards}
.lg-titulo .lg-cifra{margin-top:28px;font-size:96px;max-width:100%;white-space:nowrap;overflow:hidden;line-height:.9;font-weight:200;letter-spacing:-.05em;color:var(--texto)}
.lg-titulo .lg-cifra-e{margin-top:10px;font:400 13px/1.4 var(--lg-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--lg-t3)}
.lg-etiqueta[data-tapada]{opacity:0!important}
.lg-etiqueta{display:flex;align-items:center;gap:8px;font:500 19px/1.1 var(--fuente);color:var(--texto);background:rgba(5,6,10,.62);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(243,246,248,.14);padding:7px 13px 7px 10px;border-radius:999px;white-space:nowrap;pointer-events:none;transition:border-color .3s,transform .3s}
.lg-etiqueta::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--lg-c,var(--acento));box-shadow:0 0 10px var(--lg-c,var(--acento))}
.lg-etiqueta small{font:400 12px var(--lg-mono);color:var(--lg-t2);letter-spacing:.04em}
.lg-etiqueta.on{border-color:var(--lg-c,var(--acento));transform:scale(1.06)}
.lg-controles{position:absolute;left:72px;bottom:56px;display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;z-index:6;max-width:440px;opacity:0;animation:lgIn .6s .6s forwards}
.lg-boton{font:500 18px var(--fuente);color:#05060A;background:var(--acento);border:0;border-radius:999px;padding:13px 22px;cursor:pointer;transition:transform .15s,box-shadow .2s}
.lg-boton:hover{transform:translateY(-1px);box-shadow:0 0 24px color-mix(in srgb,var(--acento) 45%,transparent)}
.lg-boton.sec{background:transparent;color:var(--texto);border:1px solid var(--lg-linea)}
.lg-seg{display:flex;padding:4px;border-radius:999px;background:rgba(243,246,248,.06);border:1px solid var(--lg-linea);position:relative}
.lg-seg button{position:relative;z-index:1;font:500 17px var(--fuente);color:var(--lg-t2);background:none;border:0;padding:10px 18px;border-radius:999px;cursor:pointer;transition:color .25s}
.lg-seg button.on{color:#05060A}
.lg-seg i{position:absolute;top:4px;bottom:4px;border-radius:999px;background:var(--acento);transition:left .45s var(--lg-ease),width .45s var(--lg-ease)}
.lg-slider{display:flex;flex-direction:column;gap:10px;font:400 12px var(--lg-mono);letter-spacing:.1em;text-transform:uppercase;color:var(--lg-t2);min-width:260px}
.lg-slider b{font:300 22px var(--fuente);letter-spacing:0;text-transform:none;color:var(--texto)}
.lg-slider input{-webkit-appearance:none;appearance:none;width:100%;height:28px;background:transparent;cursor:pointer}
.lg-slider input::-webkit-slider-runnable-track{height:2px;background:linear-gradient(90deg,var(--acento) var(--p,0%),var(--lg-linea) var(--p,0%))}
.lg-slider input::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-10px;border-radius:50%;background:var(--fondo);border:2px solid var(--acento);box-shadow:0 0 14px color-mix(in srgb,var(--acento) 50%,transparent)}
.lg-slider input::-moz-range-track{height:2px;background:var(--lg-linea)}
.lg-slider input::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:var(--fondo);border:2px solid var(--acento)}
.lg-pista{position:absolute;right:40px;bottom:36px;z-index:6;display:flex;align-items:center;gap:10px;font:400 12px var(--lg-mono);letter-spacing:.12em;text-transform:uppercase;color:var(--lg-t3);pointer-events:none;opacity:0;animation:lgIn .6s 1.6s forwards;transition:opacity .6s}
.lg-pista i{width:22px;height:22px;border-radius:50%;border:1.5px solid var(--lg-t3);position:relative}
.lg-pista i::after{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--acento);animation:lgLate 1.6s ease-in-out infinite}
.lg-lt{position:absolute;left:72px;right:72px;display:flex;justify-content:space-between;z-index:4}
.lg-lt::before{content:"";position:absolute;left:0;right:0;top:11px;height:1px;background:var(--lg-linea)}
.lg-lt::after{content:"";position:absolute;left:0;right:0;top:11px;height:2px;background:var(--acento);transform-origin:left;transform:scaleX(0);animation:lgW 1.4s .2s var(--lg-ease) forwards}
.lg-hito{position:relative;flex:1;padding-top:40px;padding-right:16px;opacity:0;animation:lgIn .6s forwards}
.lg-hito::before{content:"";position:absolute;top:4px;left:0;width:16px;height:16px;border-radius:50%;background:var(--fondo);border:2px solid var(--acento);z-index:1}
.lg-hito b{display:block;font:400 15px var(--lg-mono);letter-spacing:.06em;color:var(--acento)}
.lg-hito span{display:block;margin-top:10px;font-size:22px;font-weight:300;max-width:240px;line-height:1.25}
@keyframes lgIn{to{opacity:1;transform:none}}
@keyframes lgW{to{transform:scaleX(1)}}
@keyframes lgGira{to{transform:rotate(360deg)}}
@keyframes lgLate{50%{transform:scale(.5);opacity:.4}}
`;
document.head.appendChild(estilo);

/* ---------------- 2D ---------------- */
let bloqueTitulo = null;

export function titulo(texto, bajada) {
  // Si la IA además escribió su propio título en HTML, se oculta para que no se encimen.
  const ocultarDuplicados = () =>
    raiz().querySelectorAll("h1, h2").forEach((h) => {
      if (!h.closest(".lg-titulo")) h.style.display = "none";
    });
  ocultarDuplicados();
  setTimeout(ocultarDuplicados, 0);
  if (bloqueTitulo) bloqueTitulo.remove();
  const d = document.createElement("div");
  d.className = "lg-titulo";
  const k = document.createElement("div");
  k.className = "lg-k";
  k.innerHTML = "<i></i>";
  k.append("generada en vivo · tocala");
  d.appendChild(k);
  const h = document.createElement("h1");
  h.textContent = texto;
  if (texto && texto.length > 34) h.style.fontSize = "44px";
  d.appendChild(h);
  if (bajada) {
    const p = document.createElement("p");
    p.textContent = bajada;
    d.appendChild(p);
  }
  raiz().appendChild(d);
  bloqueTitulo = d;
  return d;
}

/** Párrafo debajo del título (columna izquierda), sin posicionar nada a mano. */
export function nota(texto, { destacado = false } = {}) {
  if (!bloqueTitulo) titulo("");
  const p = document.createElement("p");
  p.textContent = texto;
  p.style.cssText = `margin-top:18px;font-size:${destacado ? 26 : 21}px;line-height:1.35;font-weight:${destacado ? 400 : 300};color:${
    destacado ? "var(--acento)" : "var(--lg-t2)"
  };opacity:0;transform:translateY(16px);animation:lgIn .6s ${0.4 + bloqueTitulo.children.length * 0.12}s forwards`;
  bloqueTitulo.appendChild(p);
  return p;
}

/**
 * Cifra grande que cuenta hasta su valor, debajo del título.
 * LG.cifra('70%', 'menos tiempo') · devuelve { el, ir(nuevoValor) }.
 */
export function cifra(valor, etiquetaTexto = "", { duracion = 1.6 } = {}) {
  if (!bloqueTitulo) titulo("");
  const el = document.createElement("div");
  el.className = "lg-cifra";
  const e = document.createElement("div");
  e.className = "lg-cifra-e";
  e.textContent = etiquetaTexto;
  bloqueTitulo.append(el, e);
  // Un número crudo de JS (58.71932773109244) nunca llega a pantalla: se redondea a lo legible.
  const legible = (v) => {
    const t = typeof v === "number" ? String(v) : String(v ?? "");
    return t.replace(/-?\d+\.\d{3,}/g, (x) => {
      const n = Number(x);
      const d = Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
      return n.toLocaleString("es-AR", { maximumFractionDigits: d });
    });
  };
  // La cifra entra siempre en su columna: si el texto es largo, la letra se achica.
  const ajustar = () => {
    el.style.fontSize = "";
    const ancho = bloqueTitulo?.clientWidth || 480;
    let tam = parseFloat(getComputedStyle(el).fontSize) || 96;
    while (el.scrollWidth > ancho && tam > 28) { tam -= 6; el.style.fontSize = tam + "px"; }
  };
  const partir = (v) => {
    const m = String(v).match(/^(\D*?)(-?\d[\d.,]*)(.*)$/);
    if (!m) return null;
    let n = m[2];
    const dec = /,\d{1,2}$/.test(n) ? n.split(",")[1].length : /\.\d{1,2}$/.test(n) && !/,/.test(n) ? n.split(".")[1].length : 0;
    const num = parseFloat(dec && n.includes(",") ? n.replace(/\./g, "").replace(",", ".") : dec ? n.replace(/,/g, "") : n.replace(/[.,]/g, ""));
    return { pre: m[1], num, suf: m[3], dec, agrupa: /\d[.,]\d{3}/.test(n) };
  };
  let actual = 0;
  const ir = (v0) => {
    const v = legible(v0);
    const p = partir(v);
    if (!p || !isFinite(p.num)) { el.textContent = v; ajustar(); return Promise.resolve(); }
    const desde = actual;
    return tween(duracion, (t) => {
      actual = desde + (p.num - desde) * t;
      el.textContent = p.pre + actual.toLocaleString("es-AR", { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec, useGrouping: p.agrupa }) + p.suf;
      if (t === 0 || t === 1) ajustar();
    }, (t) => 1 - Math.pow(1 - t, 4));
  };
  el.textContent = legible(valor);
  requestAnimationFrame(ajustar);
  setTimeout(() => ir(valor), 350);
  return { el, ir };
}

let panelControles = null;
function panel() {
  if (!panelControles || !panelControles.isConnected) {
    panelControles = document.createElement("div");
    panelControles.className = "lg-controles";
    raiz().appendChild(panelControles);
  }
  return panelControles;
}

/**
 * Controles abajo a la izquierda. Tipos:
 *  { tipo: 'boton', etiqueta, alClick, secundario? }
 *  { tipo: 'slider', etiqueta, min, max, valor, paso?, unidad?, alCambiar }
 *  { tipo: 'opciones', opciones: ['A','B'], alElegir(i) }
 */
export function controles(items = []) {
  const p = panel();
  for (const it of items) {
    if (it.tipo === "boton") {
      const b = document.createElement("button");
      b.className = "lg-boton" + (it.secundario ? " sec" : "");
      b.textContent = it.etiqueta;
      b.addEventListener("click", () => it.alClick?.());
      p.appendChild(b);
    } else if (it.tipo === "slider") {
      const l = document.createElement("label");
      l.className = "lg-slider";
      const t = document.createElement("span");
      const i = document.createElement("input");
      i.type = "range";
      i.min = it.min ?? 0;
      i.max = it.max ?? 100;
      i.step = it.paso ?? "any";
      i.value = it.valor ?? i.min;
      const pintar = () => {
        const v = Math.round(+i.value * 10) / 10;
        t.innerHTML = "";
        t.append(it.etiqueta + " ");
        const b = document.createElement("b");
        b.textContent = `${v.toLocaleString("es-AR")}${it.unidad ?? ""}`;
        t.append(b);
        i.style.setProperty("--p", `${((+i.value - +i.min) / (+i.max - +i.min || 1)) * 100}%`);
      };
      pintar();
      i.addEventListener("input", () => { pintar(); it.alCambiar?.(+i.value); });
      l.append(t, i);
      p.appendChild(l);
    } else if (it.tipo === "opciones") {
      p.appendChild(segmentado(it.opciones ?? [], (k) => it.alElegir?.(k)).el);
    }
  }
  return p;
}

function segmentado(opciones, alElegir, inicial = 0) {
  const s = document.createElement("div");
  s.className = "lg-seg";
  const marca = document.createElement("i");
  s.appendChild(marca);
  const botones = opciones.map((o, k) => {
    const b = document.createElement("button");
    b.textContent = o;
    b.addEventListener("click", () => elegir(k, true));
    s.appendChild(b);
    return b;
  });
  const elegir = (k, avisa) => {
    botones.forEach((b, j) => b.classList.toggle("on", j === k));
    requestAnimationFrame(() => {
      marca.style.left = botones[k].offsetLeft + "px";
      marca.style.width = botones[k].offsetWidth + "px";
    });
    if (avisa) alElegir(k);
  };
  setTimeout(() => elegir(inicial, false), 30);
  return { el: s, elegir };
}

/**
 * Estados que se tocan: un selector segmentado que anima de un estado al otro.
 * LG.conmutador(['Antes', 'Después'], (p) => { ... })  // p va de 0 a n-1, continuo
 * Devuelve { ir(i) }. Con auto: true (por defecto) recorre los estados solo hasta que alguien toca.
 */
export function conmutador(estados, fn, { duracion = 1.1, auto = true, pausa = 2.6 } = {}) {
  let p = 0;
  let manual = false;
  let anim = 0;
  const mover = (k) => {
    const desde = p;
    const id = ++anim;
    return tween(duracion, (t) => { if (id === anim) { p = desde + (k - desde) * t; fn(p); } });
  };
  const seg = segmentado(estados, (k) => { manual = true; mover(k); });
  panel().appendChild(seg.el);
  fn(0);
  if (auto) {
    (async () => {
      let k = 0;
      await espera(1.8);
      while (!manual) {
        k = (k + 1) % estados.length;
        seg.elegir(k, false);
        await mover(k);
        await espera(pausa);
      }
    })();
  }
  return { ir: (k) => { manual = true; seg.elegir(k, false); return mover(k); }, get valor() { return p; } };
}

export function lineaDeTiempo(hitos = [], { zona = "abajo" } = {}) {
  const c = document.createElement("div");
  c.className = "lg-lt";
  c.style.top = zona === "medio" ? "330px" : zona === "arriba" ? "200px" : "520px";
  hitos.forEach((h, i) => {
    const d = document.createElement("div");
    d.className = "lg-hito";
    d.style.animationDelay = `${0.3 + i * 0.25}s`;
    const b = document.createElement("b");
    b.textContent = h.marca;
    const s = document.createElement("span");
    s.textContent = h.texto;
    d.append(b, s);
    c.appendChild(d);
  });
  raiz().appendChild(c);
  return c;
}

const suave = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));

export function tween(duracion, fn, ease = suave) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const paso = (ahora) => {
      const p = Math.min(1, (ahora - t0) / (duracion * 1000));
      fn(ease(p));
      if (p < 1) requestAnimationFrame(paso);
      else resolve();
    };
    requestAnimationFrame(paso);
  });
}

/* ---------------- 3D ---------------- */

/**
 * Escena armada: luz de estudio Ácido, niebla, entrada de cámara, órbita con
 * inercia, encuadre automático y pista «arrastrá para girar».
 * Escena sobria: fondo noche liso, luz de estudio limpia. Sin niebla ni decorado.
 * Opciones: zona 'derecha' | 'completa', camara, objetivo, autoRotar, piso (sombra de contacto suave bajo el modelo), entrada.
 */
export function escena3d({ zona = "derecha", camara = [0, 1.2, 6], objetivo = [0, 0, 0], autoRotar = true, piso = false, entrada = true, pista = true } = {}) {
  const cont = document.createElement("div");
  cont.className = "lg-escena";
  cont.style.cssText =
    zona === "completa"
      ? "position:absolute;inset:0;overflow:hidden"
      : "position:absolute;top:0;right:0;bottom:0;width:62%;overflow:hidden";
  raiz().appendChild(cont);
  const ancho = cont.clientWidth || (zona === "completa" ? 1280 : 794);
  const alto = cont.clientHeight || 720;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Los estilos van antes de setSize: si no, pisan el ancho y alto CSS del canvas y en
  // pantallas de densidad 2 o más la escena se dibuja al doble y descentrada.
  renderer.domElement.style.cssText = "display:block;touch-action:none;cursor:grab";
  renderer.setSize(ancho, alto);
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  cont.appendChild(renderer.domElement);

  const etiquetas = new CSS2DRenderer();
  etiquetas.setSize(ancho, alto);
  etiquetas.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
  cont.appendChild(etiquetas.domElement);

  const scene = new THREE.Scene();
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
  } catch {}

  const camera = new THREE.PerspectiveCamera(38, ancho / alto, 0.05, 200);
  camera.position.set(...camara);

  scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x1a1c22, 0.85));
  const llave = new THREE.DirectionalLight(0xffffff, 2.4);
  llave.position.set(4, 7, 5);
  scene.add(llave);
  const contra = new THREE.DirectionalLight(0xdfe8ff, 1.6);
  contra.position.set(-5, 2, -5);
  scene.add(contra);
  const relleno = new THREE.PointLight(0xfff4e6, 10, 30);
  relleno.position.set(-4, -2, 4);
  scene.add(relleno);

  // Sombra de contacto: un óvalo oscuro y difuso bajo el modelo, solo para leer el volumen.
  let grilla = null;
  if (piso) {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 128;
    const g2 = lienzo.getContext("2d");
    const grad = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 128, 128);
    grilla = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lienzo), transparent: true, depthWrite: false, toneMapped: false }),
    );
    grilla.rotation.x = -Math.PI / 2;
    grilla.userData.lgDecorado = true;
    scene.add(grilla);
  }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...objetivo);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.autoRotate = autoRotar;
  controls.autoRotateSpeed = 0.9;
  let pistaEl = null;
  if (pista) {
    pistaEl = document.createElement("div");
    pistaEl.className = "lg-pista";
    pistaEl.innerHTML = "<i></i>";
    pistaEl.append("arrastrá para girar");
    raiz().appendChild(pistaEl);
  }
  controls.addEventListener("start", () => {
    controls.autoRotate = false;
    renderer.domElement.style.cursor = "grabbing";
    if (pistaEl) pistaEl.style.opacity = "0";
  });
  controls.addEventListener("end", () => (renderer.domElement.style.cursor = "grab"));

  // Encuadre automático: la cámara se acomoda para que el modelo entre completo.
  let entradaAnim = null;
  const medir = () => {
    const caja = new THREE.Box3();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if ((o.isMesh || o.isPoints || o.isLine) && o.visible && o.geometry && !o.userData.lgDecorado && !o.parent?.userData?.lgDecorado) caja.expandByObject(o);
    });
    return caja;
  };
  const distanciaPara = (radio, margen) => {
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    return (radio * margen) / Math.sin(Math.min(vfov, hfov) / 2);
  };
  const encuadrar = (margen = 1.2, animar = false) => {
    const caja = medir();
    if (caja.isEmpty()) return;
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const dist = distanciaPara(esfera.radius, margen);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.2, 1).normalize();
    controls.target.copy(esfera.center);
    const final = esfera.center.clone().add(dir.clone().multiplyScalar(dist));
    camera.near = Math.max(0.01, dist / 100);
    camera.far = dist * 20;
    if (grilla) {
      grilla.position.set(esfera.center.x, caja.min.y - 0.005, esfera.center.z);
      grilla.scale.set((caja.max.x - caja.min.x) * 1.5 + 0.4, (caja.max.z - caja.min.z) * 1.5 + 0.4, 1);
    }
    if (animar) {
      // Entrada de cámara: viene de más lejos y un poco de costado.
      const desde = esfera.center.clone().add(dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.5).multiplyScalar(dist * 1.6));
      desde.y += esfera.radius * 0.6;
      entradaAnim = { desde, hasta: final, t0: performance.now(), dur: 1700 };
      camera.position.copy(desde);
    } else camera.position.copy(final);
    camera.updateProjectionMatrix();
  };

  // La escena creció: la cámara se desliza hasta que entra todo, sin cortar el giro ni saltar.
  let paseo = null;
  const acomodar = (margen = 1.08, duracion = 1600) => {
    const caja = medir();
    if (caja.isEmpty()) return;
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const dist = distanciaPara(esfera.radius, margen);
    camera.near = Math.min(camera.near, Math.max(0.01, dist / 100));
    camera.far = Math.max(camera.far, dist * 20);
    camera.updateProjectionMatrix();
    paseo = {
      t0: performance.now(), duracion, hasta: esfera.center, dist, desde: controls.target.clone(),
      dist0: camera.position.distanceTo(controls.target),
      piso: grilla && {
        p0: grilla.position.clone(), s0: grilla.scale.clone(),
        p1: new THREE.Vector3(esfera.center.x, caja.min.y - 0.005, esfera.center.z),
        s1: new THREE.Vector3((caja.max.x - caja.min.x) * 1.5 + 0.4, (caja.max.z - caja.min.z) * 1.5 + 0.4, 1),
      },
    };
  };
  const pasear = () => {
    const p = Math.min(1, (performance.now() - paseo.t0) / paseo.duracion);
    const e = suave(p);
    const brazo = camera.position.clone().sub(controls.target);
    controls.target.lerpVectors(paseo.desde, paseo.hasta, e);
    camera.position.copy(controls.target).add(brazo.setLength(paseo.dist0 + (paseo.dist - paseo.dist0) * e));
    if (paseo.piso) {
      grilla.position.lerpVectors(paseo.piso.p0, paseo.piso.p1, e);
      grilla.scale.lerpVectors(paseo.piso.s0, paseo.piso.s1, e);
    }
    if (p >= 1) paseo = null;
  };

  const callbacks = [];
  const reloj = new THREE.Clock();
  let primero = true;
  let cuadros = 0;
  let errorAvisado = false;
  renderer.setAnimationLoop(() => {
    if (++cuadros === 2) encuadrar(1.3, entrada);
    const dt = Math.min(reloj.getDelta(), 0.05);
    const t = reloj.elapsedTime;
    if (entradaAnim) {
      const p = Math.min(1, (performance.now() - entradaAnim.t0) / entradaAnim.dur);
      const e = 1 - Math.pow(1 - p, 3);
      camera.position.lerpVectors(entradaAnim.desde, entradaAnim.hasta, e);
      if (p >= 1) entradaAnim = null;
    }
    for (const fn of callbacks) {
      try { fn(t, dt); } catch (e) { if (!errorAvisado) { errorAvisado = true; avisar("error", String(e?.message ?? e)); } }
    }
    if (paseo && !entradaAnim) pasear();
    if (!entradaAnim) controls.update();
    else camera.lookAt(controls.target);
    renderer.render(scene, camera);
    etiquetas.render(scene, camera);
    // Etiquetas que se pisan: cada tanto se oculta la que llegó después (nunca un amontonamiento).
    if ((++_cuadrosEtq & 15) === 0) despejarEtiquetas(etiquetas.domElement);
    if (primero) { primero = false; listo(); }
  });

  /* Tocar objetos: hover ilumina, click/tap dispara. */
  const tocables = [];
  const ray = new THREE.Raycaster();
  const puntero = new THREE.Vector2();
  let encima = null;
  let bajo = null;
  const buscar = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    puntero.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(puntero, camera);
    const hits = ray.intersectObjects(tocables.map((x) => x.obj), true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !tocables.find((x) => x.obj === o)) o = o.parent;
    return tocables.find((x) => x.obj === o) ?? null;
  };
  const brillar = (item, on) => {
    item?.obj.traverse((m) => {
      if (m.isMesh && m.material?.emissive) {
        m.material.emissive.copy(on ? color(item.color) : new THREE.Color(0));
        m.material.emissiveIntensity = on ? 0.35 : 0;
      }
    });
    item?.etiqueta?.element.classList.toggle("on", !!on);
  };
  renderer.domElement.addEventListener("pointermove", (ev) => {
    if (!tocables.length) return;
    const it = buscar(ev);
    if (it !== encima) { brillar(encima, false); brillar(it, true); encima = it; }
    renderer.domElement.style.cursor = it ? "pointer" : "grab";
  });
  renderer.domElement.addEventListener("pointerdown", (ev) => { bajo = { x: ev.clientX, y: ev.clientY }; });
  renderer.domElement.addEventListener("pointerup", (ev) => {
    if (!bajo || Math.hypot(ev.clientX - bajo.x, ev.clientY - bajo.y) > 6) return;
    const it = buscar(ev);
    if (it) { controls.autoRotate = false; it.fn(it.obj); }
  });

  const esc = {
    THREE, scene, camera, renderer, controls, encuadrar,
    agregar: (...objs) => { scene.add(...objs); return objs[0]; },
    cada: (fn) => { callbacks.push(fn); },
    /** esc.tocar(objeto, (obj) => {...}, { color: 'lima' }): al pasar se ilumina; al tocar llama a fn. */
    tocar: (obj, fn, { color: c = "acento" } = {}) => {
      obj.traverse((m) => { if (m.isMesh && m.material && !Array.isArray(m.material)) m.material = m.material.clone(); });
      const etq = obj.children.find((h) => h.isCSS2DObject);
      tocables.push({ obj, fn, color: c, etiqueta: etq });
      return obj;
    },
    /** Gira la cámara alrededor del objetivo hasta un ángulo (radianes), animado. */
    orbitar: (angulo, duracion = 1.4) => {
      controls.autoRotate = false;
      const off = camera.position.clone().sub(controls.target);
      const r = Math.hypot(off.x, off.z);
      const a0 = Math.atan2(off.x, off.z);
      return tween(duracion, (p) => {
        const a = a0 + (angulo - a0) * p;
        camera.position.set(controls.target.x + Math.sin(a) * r, camera.position.y, controls.target.z + Math.cos(a) * r);
      });
    },
  };
  viva = { esc, medir, acomodar, quitar: (fn) => callbacks.splice(callbacks.indexOf(fn) >>> 0, 1), asentada: () => cuadros > 3 && !entradaAnim };
  return esc;
}

/* ---------------- la escena crece mientras el speaker habla ---------------- */
/** La última escena creada en esta slide. */
let viva = null;

/**
 * Suma una pieza a la escena que ya está en pantalla, sin reiniciar nada: entra creciendo desde
 * su propio centro y la cámara se desliza para que entre todo. Si la pieza falla, se saca y
 * la escena queda como estaba. `dibujar(LG, esc, THREE, caja)` es código de la IA.
 */
export async function crecer(id, dibujar) {
  const grupo = new THREE.Group();
  const propios = [];
  let caida = false;
  const fallar = (e) => {
    if (caida) return;
    caida = true;
    grupo.traverse((o) => o.isCSS2DObject && o.element.remove());
    grupo.removeFromParent();
    propios.forEach((fn) => viva?.quitar(fn));
    avisar("pieza-error", `${id}|${e?.message ?? e}`);
  };
  try {
    if (!viva) throw new Error("la slide no tiene escena 3D");
    while (!viva.asentada()) await espera(0.1);
    const { esc } = viva;
    const b = viva.medir();
    const caja = {
      min: b.min.toArray(), max: b.max.toArray(),
      centro: b.getCenter(new THREE.Vector3()).toArray(), radio: b.getBoundingSphere(new THREE.Sphere()).radius,
    };
    const agregar = (...objs) => { grupo.add(...objs); return objs[0]; };
    const cada = (fn) => {
      const segura = (t, dt) => { if (!caida) try { fn(t, dt); } catch (e) { fallar(e); } };
      propios.push(segura);
      esc.cada(segura);
    };
    const nada = () => ({ textContent: "", ir() {} });
    const kit = { ...KIT, titulo: nada, nota: nada, cifra: nada, controles: nada, conmutador: nada, lineaDeTiempo: nada, escena3d: () => suya };
    const suya = { ...esc, scene: grupo, agregar, cada, encuadrar: () => {}, orbitar: () => {} };
    await dibujar(kit, suya, THREE, caja);
    if (caida) return;
    if (!grupo.children.length) throw new Error("la pieza quedó vacía");
    esc.scene.add(grupo);
    const suCaja = new THREE.Box3().setFromObject(grupo);
    if (![...suCaja.min, ...suCaja.max].every(Number.isFinite)) throw new Error("la pieza no tiene tamaño");
    const centro = suCaja.getCenter(new THREE.Vector3());
    viva.acomodar();
    grupo.traverse((o) => o.isCSS2DObject && o.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 500, fill: "backwards" }));
    const abrir = (p) => {
      const s = Math.max(0.001, p);
      grupo.scale.setScalar(s);
      grupo.position.copy(centro).multiplyScalar(1 - s);
    };
    abrir(0);
    avisar("pieza-lista", id);
    await tween(1.1, abrir);
  } catch (e) {
    fallar(e);
  }
}

/** Material sólido Ácido (MeshPhysicalMaterial con un poco de laca). */
export function material(c = "acento", opciones = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: color(c),
    roughness: 0.38,
    metalness: 0.05,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
    ...opciones,
  });
}

/** Cristal: translúcido, frío, deja ver lo de adentro (sin pasada extra de render). */
export function vidrio(c = "texto", opciones = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: color(c),
    roughness: 0.12,
    metalness: 0,
    clearcoat: 1,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...opciones,
  });
}

/** Luz propia: no depende de la iluminación (energía, señal, flujo). */
export function brillo(c = "acento", opciones = {}) {
  return new THREE.MeshBasicMaterial({ color: color(c), toneMapped: false, ...opciones });
}

/** Contorno técnico (aristas) sobre cada malla del objeto. */
export function contorno(objeto, c = "texto", opacidad = 0.35) {
  const mat = new THREE.LineBasicMaterial({ color: color(c), transparent: true, opacity: opacidad });
  const mallas = [];
  objeto.traverse((o) => { if (o.isMesh && o.geometry) mallas.push(o); });
  for (const o of mallas) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), mat));
  return objeto;
}

const FORMAS = {
  caja: ([x = 1, y = 1, z = 1]) => new THREE.BoxGeometry(x, y, z, 1, 1, 1),
  esfera: ([r = 0.5]) => new THREE.SphereGeometry(r, 48, 32),
  cilindro: ([r = 0.5, h = 1]) => new THREE.CylinderGeometry(r, r, h, 48),
  cono: ([r = 0.5, h = 1]) => new THREE.ConeGeometry(r, h, 48),
  capsula: ([r = 0.3, h = 1]) => new THREE.CapsuleGeometry(r, h, 8, 24),
  toro: ([r = 0.6, t = 0.12]) => new THREE.TorusGeometry(r, t, 24, 96),
  anillo: ([r = 0.6, t = 0.03]) => new THREE.TorusGeometry(r, t, 12, 128),
  placa: ([x = 2, z = 1.4, y = 0.06]) => new THREE.BoxGeometry(x, y, z),
  icosaedro: ([r = 0.6]) => new THREE.IcosahedronGeometry(r, 0),
};

/**
 * Pieza rápida: LG.pieza('caja', { tam: [2, 0.1, 1.4], color: 'lima', pos: [0, 0, 0], rot: [0, 0, 0], vidrio: false, borde: false })
 * Formas: caja, esfera, cilindro, cono, capsula, toro, anillo, placa, icosaedro.
 */
export function pieza(forma = "caja", { tam = [], color: c = "acento", pos = [0, 0, 0], rot = [0, 0, 0], vidrio: esVidrio = false, borde = false, mat } = {}) {
  const geo = (FORMAS[forma] ?? FORMAS.caja)(Array.isArray(tam) ? tam : [tam]);
  const m = new THREE.Mesh(geo, mat ?? (esVidrio ? vidrio(c) : material(c)));
  m.position.set(...pos);
  m.rotation.set(...rot);
  if (borde || esVidrio) contorno(m, esVidrio ? c : "texto", esVidrio ? 0.6 : 0.3);
  return m;
}

export function etiqueta(objeto, texto, offset = [0, 0.5, 0], { color: c, detalle } = {}) {
  const d = document.createElement("div");
  d.className = "lg-etiqueta";
  d.appendChild(document.createTextNode(texto ?? ""));
  if (detalle) {
    const s = document.createElement("small");
    s.textContent = detalle;
    d.appendChild(s);
  }
  if (c) d.style.setProperty("--lg-c", css(c));
  const e = new CSS2DObject(d);
  e.position.set(...offset);
  objeto.add(e);
  return e;
}

/**
 * Capas apiladas (cómo se compone algo: una pila de tecnologías, las capas de un material, de una red…).
 * LG.capas([{ nombre: 'Interfaz', color: 'texto', alto: 0.06, vidrio: true }, ...], { ancho: 2.4, fondo: 1.6 })
 * Devuelve un Group cuyas hijas son las capas (de abajo hacia arriba): sirve directo con LG.explotar.
 */
export function capas(lista = [], { ancho = 2.4, fondo = 1.6, separacion = 0.02, etiquetas: conEtiquetas = true } = {}) {
  const g = new THREE.Group();
  let y = 0;
  const altos = lista.map((c) => c.alto ?? 0.12);
  const total = altos.reduce((a, b) => a + b, 0) + separacion * (lista.length - 1);
  lista.forEach((c, i) => {
    const h = altos[i];
    const m = pieza("caja", { tam: [ancho, h, fondo], color: c.color ?? ["acento", "acento2", "cian", "texto"][i % 4], vidrio: c.vidrio, borde: true });
    m.position.y = y + h / 2 - total / 2;
    y += h + separacion;
    // Etiquetas en una columna pareja aunque las capas sean finas (no se enciman).
    const yEtq = (i - (lista.length - 1) / 2) * 0.34 - m.position.y;
    if (conEtiquetas && c.nombre) {
      m.userData.etq = etiqueta(m, c.nombre, [ancho / 2 + 0.35, yEtq, fondo / 2], { color: c.color, detalle: c.detalle });
      m.userData.etqY = yEtq;
    }
    m.name = c.nombre ?? `capa${i}`;
    g.add(m);
  });
  return g;
}

/**
 * Partículas en volumen. Herramienta OPCIONAL: solo cuando la idea lo pide
 * (dispersión, una nube de datos, un gas). Nunca como decoración de fondo.
 */
export function particulas(esc, { cantidad = 400, radio = 3.5, color: c = "acento2", tam = 0.03, velocidad = 0.06 } = {}) {
  const pos = new Float32Array(cantidad * 3);
  for (let i = 0; i < cantidad; i++) {
    const r = radio * Math.cbrt(Math.random());
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7, r * Math.sin(ph) * Math.sin(th)], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: color(c), size: tam, transparent: true, opacity: 0.7, depthWrite: false, sizeAttenuation: true }));
  pts.userData.lgDecorado = true;
  esc.cada((t, dt) => { pts.rotation.y += dt * velocidad; pts.position.y = Math.sin(t * 0.4) * 0.05; });
  esc.agregar(pts);
  return pts;
}

export function explotar(grupo, { factor = 1.8, duracion = 1.4, auto = true } = {}) {
  const centro = new THREE.Box3().setFromObject(grupo).getCenter(new THREE.Vector3());
  grupo.worldToLocal(centro);
  const piezas = grupo.children.filter((h) => !h.isCSS2DObject).map((h) => {
    const base = h.position.clone();
    let dir = base.clone().sub(centro);
    if (dir.lengthSq() < 1e-6) dir = new THREE.Vector3(0, 1, 0).multiplyScalar(0.3);
    return { h, base, destino: centro.clone().add(dir.multiplyScalar(factor)) };
  });
  let abierto = 0;
  let manual = false;
  let anim = 0;
  const mover = () => {
    for (const { h, base, destino } of piezas) {
      h.position.lerpVectors(base, destino, abierto);
      // Etiquetas de LG.capas: en columna con todo armado, pegadas a su capa al abrir.
      if (h.userData.etq) h.userData.etq.position.y = h.userData.etqY * (1 - abierto);
    }
  };
  const ir = (a) => {
    const desde = abierto;
    const id = ++anim;
    return tween(duracion, (p) => {
      if (id !== anim) return;
      abierto = desde + (a - desde) * p;
      mover();
    });
  };
  if (auto) {
    (async () => {
      await espera(1.6);
      while (!manual) {
        await ir(1);
        await espera(2.2);
        if (manual) break;
        await ir(0);
        await espera(1.6);
      }
    })();
  }
  return {
    abrir: () => { manual = true; return ir(1); },
    cerrar: () => { manual = true; return ir(0); },
    alternar: () => { manual = true; return ir(abierto > 0.5 ? 0 : 1); },
    /** Apertura directa 0..1 (para un slider). */
    fijar: (v) => { manual = true; anim++; abierto = v; mover(); },
  };
}

export function cortar(esc, objeto, { eje = "x", duracion = 2.2, auto = true } = {}) {
  const caja = new THREE.Box3().setFromObject(objeto);
  const normal = new THREE.Vector3(eje === "x" ? -1 : 0, eje === "y" ? -1 : 0, eje === "z" ? -1 : 0);
  const min = caja.min[eje];
  const max = caja.max[eje];
  const plano = new THREE.Plane(normal, max);
  objeto.traverse((o) => {
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { m.clippingPlanes = [plano]; m.side = THREE.DoubleSide; }
    }
  });
  const fijar = (v) => { plano.constant = max - (max - min) * Math.min(1, Math.max(0, v)) * 0.5; };
  fijar(0);
  if (auto) setTimeout(() => tween(duracion, (p) => fijar(p)), 900);
  return { plano, fijar };
}

export function flujo(esc, puntos, { color: c = "acento2", cantidad = 40, velocidad = 0.2, grosor = 0.05, tubo = true } = {}) {
  const curvaF = new THREE.CatmullRomCurve3(puntos.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const grupo = new THREE.Group();
  if (tubo) {
    const t = new THREE.Mesh(
      new THREE.TubeGeometry(curvaF, 120, grosor * 1.4, 12, false),
      vidrio(c, { opacity: 0.14 }),
    );
    grupo.add(t);
  }
  const geo = new THREE.SphereGeometry(grosor, 10, 10);
  const mat = brillo(c);
  const bolitas = new THREE.InstancedMesh(geo, mat, cantidad);
  grupo.add(bolitas);
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let fase = 0;
  esc.cada((t, dt) => {
    fase = (fase + dt * velocidad) % 1;
    for (let i = 0; i < cantidad; i++) {
      const u = (i / cantidad + fase) % 1;
      curvaF.getPointAt(u, v);
      const s = 0.6 + 0.4 * Math.sin(u * Math.PI);
      m.makeScale(s, s, s).setPosition(v);
      bolitas.setMatrixAt(i, m);
    }
    bolitas.instanceMatrix.needsUpdate = true;
  });
  esc.agregar(grupo);
  // Devuelve el Group (con .curva) para que agregarlo de nuevo no rompa nada.
  grupo.curva = curvaF;
  grupo.grupo = grupo;
  grupo.velocidad = (x) => { velocidad = x; };
  return grupo;
}

export function curva(puntos) {
  return new THREE.CatmullRomCurve3(puntos.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
}

export function tubo(puntos, radio = 0.1, c = "acento2", opciones = {}) {
  return new THREE.Mesh(new THREE.TubeGeometry(curva(puntos), 96, radio, 16, false), material(c, opciones));
}

const TAM_CHICO = { caja: [0.42, 0.42, 0.42], placa: [0.6, 0.45, 0.06], cilindro: [0.2, 0.5], cono: [0.26, 0.5], capsula: [0.15, 0.3], toro: [0.22, 0.07], anillo: [0.26, 0.03], esfera: [0.26], icosaedro: [0.28] };

/**
 * Proceso en pasos, en 3D: estaciones en fila unidas por un flujo de partículas.
 * El paso activo se enciende y recorre solo; el público lo toca o usa ◀ ▶.
 * LG.pasos(esc, ['Imprimir', 'Empolvar', 'Curar', 'Prensar'], { alCambiar: (i) => {} })
 * Devuelve { grupo, estaciones, ir(i) }.
 */
export function pasos(esc, nombres = [], { alCambiar, controles: conControles = true, auto = true, separacion = 1.5, formas } = {}) {
  const n = nombres.length;
  const grupo = new THREE.Group();
  const x0 = (-(n - 1) * separacion) / 2;
  const camino = [];
  const estaciones = nombres.map((nombre, i) => {
    const e = new THREE.Group();
    const x = x0 + i * separacion;
    const z = Math.sin(i * 1.3) * 0.25;
    e.position.set(x, 0, z);
    const base = pieza("cilindro", { tam: [0.46, 0.08], color: "hondo", borde: true });
    const forma = formas?.[i] ?? "icosaedro";
    const nucleo = pieza(forma, { tam: TAM_CHICO[forma] ?? [0.26], color: "texto3", pos: [0, 0.42, 0] });
    const aro = pieza("anillo", { tam: [0.42, 0.012], mat: brillo("acento"), rot: [Math.PI / 2, 0, 0], pos: [0, 0.05, 0] });
    aro.visible = false;
    e.add(base, nucleo, aro);
    e.userData = { nucleo, aro };
    etiqueta(e, nombre, [0, 0.95, 0], { detalle: String(i + 1).padStart(2, "0") });
    camino.push([x, 0.42, z]);
    grupo.add(e);
    return e;
  });
  esc.agregar(grupo);
  if (n > 1) flujo(esc, camino, { cantidad: 14 * n, velocidad: 0.08, grosor: 0.035 });
  let activo = -1;
  let manual = false;
  const ir = (i) => {
    activo = ((i % n) + n) % n;
    estaciones.forEach((e, k) => {
      const on = k === activo;
      e.userData.aro.visible = on;
      e.userData.nucleo.material.color.copy(color(on ? "acento" : k < activo ? "acento2" : "texto3"));
      e.children.find((h) => h.isCSS2DObject)?.element.classList.toggle("on", on);
    });
    alCambiar?.(activo);
  };
  esc.cada((t) => {
    estaciones.forEach((e, k) => {
      e.userData.nucleo.rotation.y = t * (k === activo ? 1.6 : 0.3);
      const s = k === activo ? 1.25 + Math.sin(t * 4) * 0.05 : 1;
      e.userData.nucleo.scale.setScalar(s);
    });
  });
  estaciones.forEach((e, k) => esc.tocar(e, () => { manual = true; ir(k); }));
  ir(0);
  if (conControles) {
    controles([
      { tipo: "boton", etiqueta: "◀", secundario: true, alClick: () => { manual = true; ir(activo - 1); } },
      { tipo: "boton", etiqueta: "Siguiente paso ▶", alClick: () => { manual = true; ir(activo + 1); } },
    ]);
  }
  if (auto) (async () => { await espera(2.2); while (!manual) { ir(activo + 1); await espera(2.2); } })();
  return { grupo, estaciones, ir, get activo() { return activo; } };
}

/**
 * Barras 3D que crecen (comparación o dato). LG.barras(esc, [{ etiqueta: 'Opción A', valor: 30, color: 'acento' }, ...], { unidad: ' s' })
 * Devuelve { grupo, fijar(i, valor) } para conectarlo a un slider.
 */
export function barras(esc, items = [], { unidad = "", alto = 2.4, separacion = 1.1 } = {}) {
  const grupo = new THREE.Group();
  const maximo = Math.max(...items.map((i) => Math.abs(+i.valor) || 0), 1e-6);
  const x0 = (-(items.length - 1) * separacion) / 2;
  const cols = items.map((it, i) => {
    const c = it.color ?? ["acento", "cian", "acento2", "texto"][i % 4];
    const g = new THREE.Group();
    g.position.x = x0 + i * separacion;
    const geo = new THREE.BoxGeometry(0.62, 1, 0.62);
    geo.translate(0, 0.5, 0);
    const b = contorno(new THREE.Mesh(geo, material(c)), "texto", 0.3);
    b.scale.y = 0.001;
    const sombra = pieza("placa", { tam: [0.86, 0.86, 0.01], mat: vidrio("texto", { opacity: 0.08 }) });
    g.add(sombra, b);
    const tope = new THREE.Object3D();
    g.add(tope);
    const etq = etiqueta(tope, "", [0, 0.25, 0], { color: c });
    etiqueta(g, it.etiqueta, [0, -0.32, 0.4], { color: c });
    grupo.add(g);
    return { b, tope, etq, valor: 0 };
  });
  esc.agregar(grupo);
  const fijar = (i, v) => {
    const col = cols[i];
    if (!col) return;
    col.valor = v;
    const h = Math.max(0.001, (Math.abs(v) / maximo) * alto);
    col.b.scale.y = h;
    col.tope.position.y = h;
    col.etq.element.firstChild.textContent = `${Math.round(v * 10) / 10}`.replace(".", ",") + unidad;
  };
  items.forEach((it, i) => fijar(i, 0));
  setTimeout(() => tween(1.6, (p) => items.forEach((it, i) => fijar(i, (+it.valor || 0) * p)), (t) => 1 - Math.pow(1 - t, 3)), 700);
  return { grupo, fijar };
}

/** Pulso que se expande desde un punto (impacto, calor, señal). Devuelve { disparar() }. */
export function onda(esc, pos = [0, 0, 0], { color: c = "acento", radio = 1.6, periodo = 2.2, auto = true } = {}) {
  const anillos = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96), brillo(c, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(...pos);
    m.userData.lgDecorado = true;
    esc.agregar(m);
    return m;
  });
  let t0 = auto ? 0 : -1e9;
  let ahora = 0;
  esc.cada((t) => {
    ahora = t;
    anillos.forEach((m, k) => {
      const f = auto ? ((t - t0) / periodo + k / 3) % 1 : Math.min(1, (t - t0) / periodo - k * 0.15);
      const v = Math.max(0, f);
      m.scale.setScalar(0.05 + v * radio);
      m.material.opacity = v > 0 && v < 1 ? (1 - v) * 0.8 : 0;
    });
  });
  return { disparar: () => { t0 = ahora; } };
}

/* ---------------- etiquetas sin amontonarse ---------------- */
let _cuadrosEtq = 0;
function despejarEtiquetas(capa) {
  const els = [...capa.querySelectorAll(".lg-etiqueta")].filter((e) => e.offsetParent !== null || e.style.display !== "none");
  const puestas = [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const pisa = puestas.some((o) => r.left < o.right + 6 && r.right > o.left - 6 && r.top < o.bottom + 4 && r.bottom > o.top - 4);
    if (pisa) el.setAttribute("data-tapada", "");
    else { el.removeAttribute("data-tapada"); puestas.push(r); }
  }
}

/* ---------------- el mundo con sus colores reales ---------------- */

/**
 * Colores de las cosas como son. LG.color('marte'), LG.material('oro'), LG.pieza('esfera', { color: 'sangre' }).
 * La paleta Ácido es de la interfaz; lo que existe en el mundo se pinta con su color.
 */
export const REALES = {
  sol: "#FFB22E", fuego: "#FF6A1A", llama: "#FFC247", lava: "#FF3D00", brasa: "#C2280C",
  mercurio: "#9C9690", venus: "#E8C98A", tierra: "#2F6FB5", marte: "#C1440E", jupiter: "#C9A27A", saturno: "#E3CF9B",
  urano: "#9FDCE0", neptuno: "#3B5BDB", luna: "#CFCCC4", pluton: "#C8B49A", estrella: "#FFF4D6",
  oceano: "#1F5FA8", agua: "#3AA0E0", hielo: "#D6F1FF", nieve: "#F7FBFF", nube: "#F2F4F7", cielo: "#8EC9FF", noche: "#0B1530",
  hoja: "#3FA34D", pasto: "#5BAA3A", bosque: "#1F6B3A", madera: "#8B5A2B", corteza: "#5C3B1E", suelo: "#7A5230", arena: "#E2C58F", roca: "#7D7A75", barro: "#5E4128",
  sangre: "#A4161A", piel: "#E0AC8A", hueso: "#EDE6D6", musculo: "#B23A3A", neurona: "#F2C14E", celula: "#F28BA8", adn: "#5DADE2",
  oro: "#D4AF37", plata: "#C0C0C8", cobre: "#B87333", hierro: "#6E6E73", acero: "#A7ADB5", silicio: "#4A5568", vidrio_real: "#CFE8F0",
  electricidad: "#7FD4FF", luz: "#FFF6CC", oxigeno: "#E74C3C", hidrogeno: "#F5F5F5", carbono: "#2D2D2D", nitrogeno: "#3D7BD9",
  dinero: "#2E8B57", alerta: "#FF4D6D", ok: "#2ECC71",
  // Ensayo a la llama: el color con que arde cada elemento.
  sodio: "#FFC21A", cobre: "#1FE0A2", litio: "#FF1F4B", potasio: "#B57CFF", estroncio: "#FF2A1A", bario: "#A6FF4D", calcio: "#FF7A2A", boro: "#3DFF6E", cesio: "#7A8CFF",
};

const _texturas = new Map();
/** Ruido suave (value noise fractal) en [0,1], determinístico. */
function _ruido(x, y, sem = 1) {
  const h = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7 + sem * 74.7) * 43758.5453; return n - Math.floor(n); };
  let v = 0, a = 0.5, f = 1;
  for (let o = 0; o < 5; o++) {
    const xi = Math.floor(x * f), yi = Math.floor(y * f), xf = x * f - xi, yf = y * f - yi;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const a1 = h(xi, yi), b1 = h(xi + 1, yi), c1 = h(xi, yi + 1), d1 = h(xi + 1, yi + 1);
    v += a * (a1 + (b1 - a1) * u + (c1 - a1) * w + (a1 - b1 - c1 + d1) * u * w);
    a *= 0.5; f *= 2;
  }
  return v;
}
const _mezcla = (c1, c2, t) => c1.map((v, i) => v + (c2[i] - v) * Math.min(1, Math.max(0, t)));
const _rgb = (hex) => { const c = new THREE.Color(hex); return [c.r * 255, c.g * 255, c.b * 255]; };

/**
 * Textura generada (sin red): 'sol' | 'marte' | 'luna' | 'tierra' | 'jupiter' | 'venus' | 'madera' | 'roca' | 'agua' | 'lava' | 'nube'.
 * LG.textura('marte') → THREE.Texture para usar como map de un material.
 */
export function textura(nombre = "roca", { tam = 256 } = {}) {
  const clave = nombre + tam;
  if (_texturas.has(clave)) return _texturas.get(clave);
  const W = tam * 2, H = tam;
  const lienzo = document.createElement("canvas");
  lienzo.width = W; lienzo.height = H;
  const g = lienzo.getContext("2d");
  const img = g.createImageData(W, H);
  const P = {
    marte: (u, v, n, m) => _mezcla(_mezcla(_rgb("#8E2F0B"), _rgb("#D2622B"), n * 1.4 - 0.2), _rgb("#F3D6C2"), Math.abs(v - 0.5) > 0.44 ? 0.9 : m > 0.78 ? 0.25 : 0),
    luna: (u, v, n, m) => _mezcla(_rgb("#6F6C68"), _rgb("#E4E1DA"), n * 1.3 - 0.15 - (m > 0.72 ? 0.35 : 0)),
    tierra: (u, v, n, m) => {
      const polo = Math.abs(v - 0.5) > 0.42;
      const base = n > 0.52 ? _mezcla(_rgb("#2F7D32"), _rgb("#B59B6A"), (n - 0.52) * 4) : _mezcla(_rgb("#0B3D7A"), _rgb("#2F6FB5"), n * 1.6);
      const conNube = _mezcla(base, _rgb("#FFFFFF"), m > 0.62 ? (m - 0.62) * 2.6 : 0);
      return polo ? _rgb("#F4F8FB") : conNube;
    },
    sol: (u, v, n, m) => _mezcla(_mezcla(_rgb("#F07A12"), _rgb("#FFC83D"), n * 1.5 - 0.15), _rgb("#FFF6C2"), m > 0.66 ? (m - 0.66) * 3 : 0),
    lava: (u, v, n, m) => _mezcla(_rgb("#2A0A05"), _rgb("#FF5A0A"), Math.pow(m, 3) * 3),
    jupiter: (u, v, n) => { const b = Math.sin(v * 38 + n * 3) * 0.5 + 0.5; return _mezcla(_mezcla(_rgb("#A86F45"), _rgb("#EBDCC0"), b), _rgb("#C24E2E"), Math.hypot(u - 0.7, (v - 0.62) * 2) < 0.04 ? 0.8 : 0); },
    venus: (u, v, n) => _mezcla(_rgb("#B98A4C"), _rgb("#F1DDA8"), Math.sin(v * 12 + n * 6) * 0.25 + n),
    madera: (u, v, n) => _mezcla(_rgb("#5C3B1E"), _rgb("#A9733E"), Math.sin((v * 30 + n * 6) * 2) * 0.5 + 0.5),
    roca: (u, v, n, m) => _mezcla(_rgb("#4D4A46"), _rgb("#9C978F"), n * 1.2 + (m - 0.5) * 0.3),
    agua: (u, v, n, m) => _mezcla(_rgb("#0E4C8A"), _rgb("#5FC3F0"), n * 0.9 + Math.sin(u * 60 + n * 8) * 0.08),
    nube: (u, v, n, m) => _mezcla(_rgb("#C9D2DD"), _rgb("#FFFFFF"), n * 1.4 - 0.1),
  };
  const pintar = P[nombre] ?? P.roca;
  const sem = [...nombre].reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    // Ruido envuelto en el cilindro: la costura del meridiano no se nota.
    const ang = u * Math.PI * 2;
    const n = _ruido(Math.cos(ang) * 1.6 + 4, Math.sin(ang) * 1.6 + v * 3.2, sem);
    const m = _ruido(Math.cos(ang) * 4 + 9, Math.sin(ang) * 4 + v * 8, sem + 3);
    const [r, gg, b] = pintar(u, v, n, m);
    const i = (y * W + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  // Cráteres de la luna: aros claros con centro oscuro.
  g.putImageData(img, 0, 0);
  if (nombre === "luna" || nombre === "marte") {
    for (let k = 0; k < (nombre === "luna" ? 46 : 14); k++) {
      const x = (Math.sin(k * 12.9898) * 0.5 + 0.5) * W, y = (Math.sin(k * 78.233) * 0.5 + 0.5) * H * 0.8 + H * 0.1, r = 3 + (Math.sin(k * 3.7) * 0.5 + 0.5) * (nombre === "luna" ? 14 : 8);
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "rgba(40,38,36,0.28)"; g.fill();
      g.lineWidth = 1.2; g.strokeStyle = "rgba(255,255,250,0.22)"; g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(lienzo);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  _texturas.set(clave, t);
  return t;
}

/** Halo radial (luz que se derrama), como sprite aditivo. */
function _halo(c, escala) {
  const l = document.createElement("canvas");
  l.width = l.height = 128;
  const g = l.getContext("2d");
  const col = new THREE.Color(color(c));
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${rgb},0.9)`); gr.addColorStop(0.25, `rgba(${rgb},0.45)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(l);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  sp.scale.setScalar(escala);
  return sp;
}

/**
 * Fuego vivo sobre un objeto: halo que respira, brillo que titila y brasas que suben.
 * LG.fuego(esc, objeto, { color: 'fuego', intensidad: 1 }) — sirve para el sol, una vela, una explosión, calor.
 */
export function fuego(esc, objeto, { color: c = "fuego", intensidad = 1, brasas = true } = {}) {
  const caja = new THREE.Box3().setFromObject(objeto);
  const r = Math.max(0.2, caja.getSize(new THREE.Vector3()).length() / 2);
  const halo = _halo(c, r * 3.2);
  const halo2 = _halo("llama", r * 2.2);
  objeto.add(halo, halo2);
  const luz = new THREE.PointLight(color(c), 18 * intensidad, r * 14, 1.6);
  objeto.add(luz);
  let pts = null;
  if (brasas) {
    const N = 90;
    const pos = new Float32Array(N * 3), vida = new Float32Array(N);
    for (let i = 0; i < N; i++) vida[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: color("llama"), size: r * 0.07, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    objeto.add(pts);
    pts.userData = { vida, N, lgDecorado: true };
  }
  esc.cada((t, dt) => {
    const f = 1 + Math.sin(t * 7.3) * 0.04 * intensidad + Math.sin(t * 13.1 + 1) * 0.03 * intensidad;
    halo.scale.setScalar(r * 3.2 * f);
    halo2.scale.setScalar(r * 2.2 * (2 - f));
    halo.material.opacity = 0.75 + Math.sin(t * 5.1) * 0.15;
    luz.intensity = 18 * intensidad * f;
    if (pts) {
      const { vida, N } = pts.userData;
      const a = pts.geometry.attributes.position.array;
      for (let i = 0; i < N; i++) {
        vida[i] += dt * (0.35 + (i % 7) * 0.05);
        if (vida[i] > 1) vida[i] = 0;
        const ang = i * 2.399 + t * 0.3, rad = r * (0.95 + vida[i] * 0.6);
        a[i * 3] = Math.cos(ang) * rad * (1 - vida[i] * 0.3);
        a[i * 3 + 1] = Math.sin(i * 1.7) * r * 0.9 + vida[i] * r * 1.2;
        a[i * 3 + 2] = Math.sin(ang) * rad * (1 - vida[i] * 0.3);
      }
      pts.geometry.attributes.position.needsUpdate = true;
    }
  });
  return { halo, luz };
}

/**
 * Un astro con su aspecto real: LG.astro(esc, 'marte', { radio: 0.4, pos: [2, 0, 0] }).
 * 'sol' arde (fuego + luz propia); 'tierra' trae nubes; 'saturno' trae anillos. Gira sobre su eje.
 */
export function astro(esc, nombre = "luna", { radio = 0.5, pos = [0, 0, 0], giro = 0.15 } = {}) {
  const n = String(nombre).toLowerCase();
  const tex = { sol: "sol", marte: "marte", luna: "luna", tierra: "tierra", jupiter: "jupiter", saturno: "jupiter", venus: "venus", mercurio: "luna", pluton: "luna" }[n];
  const geo = new THREE.SphereGeometry(radio, 64, 40);
  const mat = n === "sol"
    ? new THREE.MeshBasicMaterial({ map: textura("sol"), toneMapped: false })
    : new THREE.MeshStandardMaterial({ map: tex ? textura(tex) : null, color: tex ? 0xffffff : color(n), roughness: 0.92, metalness: 0 });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (n === "sol") fuego(esc, m, { color: "sol", intensidad: 1.2, brasas: false });
  if (n === "tierra") {
    const nubes = new THREE.Mesh(new THREE.SphereGeometry(radio * 1.02, 48, 32), new THREE.MeshStandardMaterial({ map: textura("nube"), transparent: true, opacity: 0.35, depthWrite: false }));
    m.add(nubes);
    m.add(_halo("cielo", radio * 3).translateZ(-0.01));
  }
  if (n === "saturno") {
    const anillo = new THREE.Mesh(new THREE.RingGeometry(radio * 1.35, radio * 2.2, 96), new THREE.MeshBasicMaterial({ color: color("saturno"), side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
    anillo.rotation.x = Math.PI / 2.3;
    m.add(anillo);
  }
  esc.cada((t, dt) => { m.rotation.y += dt * giro; });
  return m;
}

/**
 * Órbita: línea fina (blanca por defecto) y, si se pasa un objeto, lo hace girar sobre ella.
 * LG.orbita(esc, 2.4, { objeto: tierra, periodo: 12, inclinacion: 0.05 }) → { linea, angulo }
 */
export function orbita(esc, radio = 2, { objeto = null, periodo = 10, inclinacion = 0, color: c = "#FFFFFF", opacidad = 0.35, centro = [0, 0, 0], fase = 0 } = {}) {
  const pts = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * radio, 0, Math.sin(a) * radio)); }
  const linea = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: color(c), transparent: true, opacity: opacidad }));
  const grupo = new THREE.Group();
  grupo.position.set(...centro);
  grupo.rotation.x = inclinacion;
  grupo.add(linea);
  esc.agregar(grupo);
  const estado = { linea, grupo, angulo: fase };
  if (objeto) {
    grupo.add(objeto);
    esc.cada((t, dt) => {
      estado.angulo += (dt / periodo) * Math.PI * 2;
      objeto.position.set(Math.cos(estado.angulo) * radio, 0, Math.sin(estado.angulo) * radio);
    });
  }
  return estado;
}

/**
 * Una llama de verdad: shader animado (núcleo blanco-amarillo, cuerpo naranja, bordes rojos, lenguas
 * que suben y titilan), siempre de frente a la cámara, con luz cálida que parpadea y chispas.
 * LG.llama(esc, { pos: [0, 0, 0], alto: 1.6, ancho: 0.8, intensidad: 1 }) → Group (ya agregado).
 * Para una vela: LG.llama(esc, { pos: [0, 1.05, 0], alto: 0.5, ancho: 0.22 }) sobre un cilindro de cera.
 */
export function llama(esc, { pos = [0, 0, 0], alto = 1.6, ancho = 0.8, intensidad = 1, chispas = true, color: c } = {}) {
  const grupo = new THREE.Group();
  grupo.position.set(...pos);
  // Color base de la llama (naranja de la madera por defecto); se cambia en vivo con grupo.cambiarColor().
  const base = c ? color(c).clone() : new THREE.Color(1.0, 0.42, 0.05);
  const uniforms = { uT: { value: 0 }, uBase: { value: base.clone() }, uI: { value: intensidad }, uSem: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uT; uniform vec3 uBase; uniform float uI; uniform float uSem;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int k=0;k<5;k++){ v+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=0.5; } return v; }
      void main(){
        float t = uT + uSem * 7.0;
        // La llama respira: su altura titila un poco.
        float alto = 0.86 + 0.1 * (n(vec2(t*2.3, uSem)) - 0.5) * 2.0;
        float y = vUv.y / alto;
        float x = (vUv.x - 0.5) * 2.0;
        // Turbulencia que sube: cuanto más arriba, más se mueve hacia los costados.
        float tur = fbm(vec2(x*2.2, y*3.0 - t*2.6));
        x += (tur - 0.5) * 0.9 * pow(y, 1.4);
        x += sin(y*5.0 - t*4.0) * 0.06 * y;
        // Gota: redondeada abajo, ancha cerca de la base, termina en punta ondulante.
        float w = 1.05 * pow(clamp(y,0.0,1.0), 0.42) * pow(clamp(1.0-y,0.0,1.0), 0.95) + 0.0001;
        float d = abs(x) / w;
        // Lenguas: el borde se come con ruido que sube.
        float lengua = fbm(vec2(x*4.0, y*6.0 - t*4.2));
        float cuerpo = 1.0 - d - (lengua - 0.45) * 0.9 * y;
        float f = smoothstep(0.0, 0.55, cuerpo) * smoothstep(1.02, 0.8, y) * smoothstep(-0.02, 0.06, y);
        if (f <= 0.001) discard;
        // Rampa de color: borde del color del elemento, cuerpo más claro, núcleo casi blanco solo adentro y abajo.
        float nucleo = smoothstep(0.55, 1.0, cuerpo) * smoothstep(0.75, 0.2, y);
        vec3 col = mix(uBase * 0.6, uBase * 1.15, smoothstep(0.0, 0.5, f));
        col = mix(col, mix(uBase, vec3(1.0, 0.97, 0.9), 0.75), nucleo);
        // Base azul de la combustión.
        col = mix(col, vec3(0.2, 0.4, 1.0), smoothstep(0.12, 0.0, y) * smoothstep(0.6, 0.0, abs(x)) * 0.6);
        gl_FragColor = vec4(col * uI, f * (0.55 + 0.45 * smoothstep(0.0, 0.5, cuerpo)));
      }`,
  });
  // Tres capas de frente a la cámara, cada una con su propia turbulencia: volumen sin saturar a blanco.
  const capasLlama = [[1, 0, 0.75], [0.78, 0.37, 0.6], [0.55, 0.71, 0.7]].map(([esc0, sem, op]) => {
    const m = mat.clone();
    m.uniforms = { ...uniforms, uSem: { value: sem }, uI: { value: intensidad * op } };
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(ancho * esc0, alto * esc0, 1, 1), m);
    pl.position.set(0, (alto * esc0) / 2, (sem - 0.35) * 0.02);
    grupo.add(pl);
    return pl;
  });
  const cuerpo = capasLlama[0];
  // Halo blanco teñido con el color de la llama: cambia junto con ella.
  const halo = _halo("#FFFFFF", Math.max(alto, ancho) * 1.9);
  halo.material.color.copy(base);
  halo.position.y = alto * 0.38;
  halo.material.opacity = 0.45;
  grupo.add(halo);
  const luz = new THREE.PointLight(base.clone(), 10 * intensidad, alto * 9, 1.7);
  luz.position.y = alto * 0.35;
  grupo.add(luz);
  let chis = null;
  if (chispas) {
    const N = 40, p = new Float32Array(N * 3), v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    chis = new THREE.Points(g, new THREE.PointsMaterial({ color: base.clone().lerp(new THREE.Color(1, 1, 1), 0.35), size: alto * 0.025, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    chis.userData = { v, N, lgDecorado: true };
    grupo.add(chis);
  }
  const cam = esc.camera;
  esc.cada((t, dt) => {
    uniforms.uT.value = t;
    // El plano frontal mira siempre a la cámara (solo gira en Y: la llama sigue vertical).
    if (cam) { const d = new THREE.Vector3().subVectors(cam.position, grupo.getWorldPosition(new THREE.Vector3())); const giro = Math.atan2(d.x, d.z); for (const c of capasLlama) c.rotation.y = giro; }
    luz.intensity = 10 * intensidad * (0.85 + 0.15 * Math.sin(t * 11.3) + 0.08 * Math.sin(t * 23.7));
    if (chis) {
      const { v, N } = chis.userData, a = chis.geometry.attributes.position.array;
      for (let i = 0; i < N; i++) {
        v[i] += dt * (0.25 + (i % 5) * 0.06); if (v[i] > 1) v[i] = 0;
        a[i * 3] = Math.sin(i * 7.1 + t * 1.3) * ancho * 0.25 * (1 + v[i]);
        a[i * 3 + 1] = alto * (0.5 + v[i] * 0.9);
        a[i * 3 + 2] = Math.cos(i * 3.3 + t) * ancho * 0.25 * (1 + v[i]);
      }
      chis.geometry.attributes.position.needsUpdate = true;
    }
  });
  // Cambio de color en vivo (ensayo a la llama, temperatura, elemento): transición suave de 0,8 s.
  let destino = base.clone();
  esc.cada((t, dt) => {
    const k = Math.min(1, dt * 4);
    uniforms.uBase.value.lerp(destino, k);
    luz.color.lerp(destino, k);
    if (chis) chis.material.color.lerp(destino.clone().lerp(new THREE.Color(1, 1, 1), 0.35), k);
    halo.material.color.lerp(destino.clone().lerp(new THREE.Color(1, 1, 1), 0.2), k);
  });
  grupo.cambiarColor = (nuevo) => { destino = color(nuevo).clone(); return grupo; };
  grupo.intensidad = (v) => { capasLlama.forEach((c, i) => (c.material.uniforms.uI.value = v * [0.75, 0.6, 0.7][i])); intensidad = v; return grupo; };
  esc.agregar(grupo);
  return grupo;
}

/**
 * Átomo de Bohr: núcleo (protones rojos, neutrones grises), órbitas finas blancas y un electrón que
 * salta de nivel. Al bajar emite un fotón del color que se le pida (la luz de la llama, un espectro).
 * const a = LG.atomo(esc, { niveles: 3, pos: [0,0,0], radio: 0.7 });
 * await a.excitar(2);  // sube al nivel 2 (0 = fundamental), brilla
 * await a.relajar('sodio');  // vuelve y suelta un fotón amarillo que sale volando
 */
export function atomo(esc, { niveles = 3, pos = [0, 0, 0], radio = 0.7, protones = 6, inclinacion = 0.35 } = {}) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.x = inclinacion;
  const nucleo = new THREE.Group();
  for (let i = 0; i < protones * 2; i++) {
    const a = i * 2.399, r = 0.11 * Math.cbrt(i + 1) * 0.9;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), material(i % 2 ? "#D9D6CF" : "#E2453A"));
    b.position.set(Math.cos(a) * r, Math.sin(i * 1.3) * r * 0.8, Math.sin(a) * r);
    nucleo.add(b);
  }
  g.add(nucleo);
  const radios = Array.from({ length: niveles }, (_, i) => radio * (1 + i * 0.75));
  for (const r of radios) {
    const pts = [];
    for (let i = 0; i <= 128; i++) { const a = (i / 128) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })));
  }
  const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 16), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, toneMapped: false }));
  const brilloE = _halo("electricidad", 0.45);
  e.add(brilloE);
  g.add(e);
  let r = radios[0], rDest = radios[0], ang = 0, energia = 0;
  esc.cada((t, dt) => {
    r += (rDest - r) * Math.min(1, dt * 5);
    ang += dt * (2.2 / Math.max(0.6, r));
    e.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    nucleo.rotation.y += dt * 0.3;
    energia += ((rDest > radios[0] ? 1 : 0) - energia) * Math.min(1, dt * 4);
    brilloE.scale.setScalar(0.45 + energia * 0.6);
  });
  esc.agregar(g);
  const fotones = [];
  const api = {
    grupo: g, electron: e, nucleo,
    excitar: (n = niveles - 1) => { rDest = radios[Math.min(niveles - 1, Math.max(0, n))]; return espera(0.6); },
    async relajar(c = "luz") {
      const desde = e.getWorldPosition(new THREE.Vector3());
      rDest = radios[0];
      await espera(0.35);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: color(c), toneMapped: false }));
      f.add(_halo(c, 0.7));
      f.position.copy(desde);
      const dir = desde.clone().sub(g.getWorldPosition(new THREE.Vector3())).normalize();
      esc.scene.add(f);
      fotones.push(f);
      await tween(1.6, (p) => { f.position.copy(desde).addScaledVector(dir, p * 4); f.scale.setScalar(1 - p * 0.3); });
      f.removeFromParent();
    },
  };
  return api;
}


/** Fondo de estrellas sutil (espacio). LG.cielo(esc, { cantidad: 900 }) */
export function cielo(esc, { cantidad = 900, radio = 40 } = {}) {
  const pos = new Float32Array(cantidad * 3);
  for (let i = 0; i < cantidad; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * s * radio, u * radio, Math.sin(a) * s * radio], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.7, depthWrite: false }));
  // Es fondo: el encuadre automático no lo cuenta.
  pts.userData.lgDecorado = true;
  esc.agregar(pts);
  return pts;
}


/** Lo que recibe el código de cada pieza que se suma (ver `crecer`). */
const KIT = { color, pieza, material, vidrio, brillo, contorno, etiqueta, capas, explotar, cortar, flujo, curva, tubo, pasos, barras, onda, particulas, tween, espera, colores, REALES, textura, fuego, astro, orbita, cielo, llama, atomo };

export { THREE };
