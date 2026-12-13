// LiveGuide · kit de slides (corre dentro del iframe aislado de cada slide).
// La IA escribe ~40 líneas que usan estas ayudas en vez de 400 desde cero.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

const raiz = () => document.getElementById("slide") ?? document.body;
const varCss = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export const colores = {
  get fondo() { return new THREE.Color(varCss("--fondo") || "#101014"); },
  get texto() { return new THREE.Color(varCss("--texto") || "#F5F4F2"); },
  get acento() { return new THREE.Color(varCss("--acento") || "#8455FF"); },
  get acento2() { return new THREE.Color(varCss("--acento2") || "#BEACFF"); },
};

function color(c) {
  if (c instanceof THREE.Color) return c;
  if (c === "acento" || c === "acento2" || c === "texto" || c === "fondo") return colores[c];
  return new THREE.Color(c ?? colores.acento);
}

export function avisar(tipo, detalle) {
  try { parent.postMessage({ lg: true, token: window.__lgToken, tipo, detalle }, "*"); } catch {}
}
export const listo = () => avisar("listo");

/* ---------------- estilos base del kit ---------------- */
const estilo = document.createElement("style");
estilo.textContent = `
.lg-titulo{position:absolute;left:72px;top:60px;max-width:520px;z-index:5;pointer-events:none}
.lg-titulo h1{font-size:56px;line-height:1.02;font-weight:650;letter-spacing:-.02em;opacity:0;transform:translateY(18px);animation:lgIn .7s .1s forwards}
.lg-titulo p{margin-top:18px;font-size:26px;line-height:1.3;color:color-mix(in srgb,var(--texto) 72%,transparent);opacity:0;transform:translateY(18px);animation:lgIn .7s .3s forwards}
.lg-etiqueta{font:500 20px/1.1 var(--fuente);color:var(--texto);background:color-mix(in srgb,var(--fondo) 78%,transparent);border:1px solid color-mix(in srgb,var(--acento2) 55%,transparent);padding:6px 12px;border-radius:999px;white-space:nowrap;pointer-events:none}
.lg-controles{position:absolute;left:72px;bottom:56px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;z-index:6;max-width:560px}
.lg-boton{font:600 20px var(--fuente);color:var(--fondo);background:var(--acento2);border:0;border-radius:999px;padding:14px 24px;cursor:pointer;transition:transform .15s}
.lg-boton:hover{transform:scale(1.04)}
.lg-slider{display:flex;flex-direction:column;gap:8px;font:500 18px var(--fuente);color:var(--texto);min-width:240px}
.lg-slider input{accent-color:var(--acento);width:100%}
.lg-lt{position:absolute;left:72px;right:72px;display:flex;justify-content:space-between;z-index:4}
.lg-lt::before{content:"";position:absolute;left:0;right:0;top:11px;height:3px;background:color-mix(in srgb,var(--acento2) 35%,transparent);transform-origin:left;animation:lgW 1.2s forwards}
.lg-hito{position:relative;flex:1;padding-top:36px;opacity:0;animation:lgIn .6s forwards}
.lg-hito::before{content:"";position:absolute;top:2px;left:0;width:22px;height:22px;border-radius:50%;background:var(--acento)}
.lg-hito b{display:block;font-size:30px;color:var(--acento2)}
.lg-hito span{display:block;margin-top:6px;font-size:22px;max-width:220px;line-height:1.25}
@keyframes lgIn{to{opacity:1;transform:none}}
@keyframes lgW{from{transform:scaleX(0)}to{transform:scaleX(1)}}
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
  const h = document.createElement("h1");
  h.textContent = texto;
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
  p.style.cssText = `margin-top:18px;font-size:${destacado ? 30 : 24}px;line-height:1.32;color:${
    destacado ? "var(--acento2)" : "color-mix(in srgb,var(--texto) 78%,transparent)"
  };opacity:0;transform:translateY(18px);animation:lgIn .6s ${0.4 + bloqueTitulo.children.length * 0.12}s forwards`;
  bloqueTitulo.appendChild(p);
  return p;
}

export function controles(items = []) {
  const panel = document.createElement("div");
  panel.className = "lg-controles";
  for (const it of items) {
    if (it.tipo === "boton") {
      const b = document.createElement("button");
      b.className = "lg-boton";
      b.textContent = it.etiqueta;
      b.addEventListener("click", () => it.alClick?.());
      panel.appendChild(b);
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
      const pintar = () => (t.textContent = `${it.etiqueta}: ${Math.round(+i.value * 10) / 10}`);
      pintar();
      i.addEventListener("input", () => { pintar(); it.alCambiar?.(+i.value); });
      l.append(t, i);
      panel.appendChild(l);
    }
  }
  raiz().appendChild(panel);
  return panel;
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
export function escena3d({ zona = "derecha", camara = [0, 1, 6], objetivo = [0, 0, 0], autoRotar = true } = {}) {
  const cont = document.createElement("div");
  cont.style.cssText =
    zona === "completa"
      ? "position:absolute;inset:0"
      : "position:absolute;top:0;right:0;bottom:0;width:62%";
  raiz().appendChild(cont);
  const ancho = cont.clientWidth || (zona === "completa" ? 1280 : 794);
  const alto = cont.clientHeight || 720;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(ancho, alto);
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  cont.appendChild(renderer.domElement);

  const etiquetas = new CSS2DRenderer();
  etiquetas.setSize(ancho, alto);
  etiquetas.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
  cont.appendChild(etiquetas.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, ancho / alto, 0.05, 200);
  camera.position.set(...camara);

  scene.add(new THREE.HemisphereLight(0xffffff, colores.fondo, 1.1));
  const luz = new THREE.DirectionalLight(0xffffff, 2.2);
  luz.position.set(4, 6, 5);
  scene.add(luz);
  const relleno = new THREE.PointLight(colores.acento, 18, 30);
  relleno.position.set(-4, -2, 3);
  scene.add(relleno);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...objetivo);
  controls.enableDamping = true;
  controls.autoRotate = autoRotar;
  controls.autoRotateSpeed = 1.2;
  controls.addEventListener("start", () => (controls.autoRotate = false));

  // Encuadre automático: la cámara se acomoda para que el modelo entre completo.
  const encuadrar = (margen = 1.25) => {
    const caja = new THREE.Box3();
    scene.traverse((o) => {
      if (o.isMesh && o.visible && o.geometry) caja.expandByObject(o);
    });
    if (caja.isEmpty()) return;
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (esfera.radius * margen) / Math.sin(Math.min(vfov, hfov) / 2);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.2, 1).normalize();
    controls.target.copy(esfera.center);
    camera.position.copy(esfera.center).add(dir.multiplyScalar(dist));
    camera.near = Math.max(0.01, dist / 100);
    camera.far = dist * 20;
    camera.updateProjectionMatrix();
  };

  const callbacks = [];
  const reloj = new THREE.Clock();
  let primero = true;
  let cuadros = 0;
  renderer.setAnimationLoop(() => {
    if (++cuadros === 2) encuadrar();
    const dt = reloj.getDelta();
    const t = reloj.elapsedTime;
    for (const fn of callbacks) {
      try { fn(t, dt); } catch (e) { avisar("error", String(e?.message ?? e)); }
    }
    controls.update();
    renderer.render(scene, camera);
    etiquetas.render(scene, camera);
    if (primero) { primero = false; listo(); }
  });

  return {
    THREE, scene, camera, renderer, controls, encuadrar,
    agregar: (...objs) => { scene.add(...objs); return objs[0]; },
    cada: (fn) => { callbacks.push(fn); },
  };
}

export function material(c = "acento", opciones = {}) {
  return new THREE.MeshStandardMaterial({
    color: color(c),
    roughness: 0.45,
    metalness: 0.08,
    side: THREE.DoubleSide,
    ...opciones,
  });
}

export function etiqueta(objeto, texto, offset = [0, 0.5, 0]) {
  const d = document.createElement("div");
  d.className = "lg-etiqueta";
  d.textContent = texto;
  const e = new CSS2DObject(d);
  e.position.set(...offset);
  objeto.add(e);
  return e;
}

export function explotar(grupo, { factor = 1.8, duracion = 1.4, auto = true } = {}) {
  const centro = new THREE.Box3().setFromObject(grupo).getCenter(new THREE.Vector3());
  grupo.worldToLocal(centro);
  const piezas = grupo.children.map((h) => {
    const base = h.position.clone();
    let dir = base.clone().sub(centro);
    if (dir.lengthSq() < 1e-6) dir = new THREE.Vector3(0, 1, 0).multiplyScalar(0.3);
    return { h, base, destino: centro.clone().add(dir.multiplyScalar(factor)) };
  });
  let abierto = 0;
  let manual = false;
  const ir = (a) => {
    const desde = abierto;
    return tween(duracion, (p) => {
      abierto = desde + (a - desde) * p;
      for (const { h, base, destino } of piezas) h.position.lerpVectors(base, destino, abierto);
    });
  };
  if (auto) {
    (async () => {
      await new Promise((r) => setTimeout(r, 1200));
      while (!manual) {
        await ir(1);
        await new Promise((r) => setTimeout(r, 1800));
        if (manual) break;
        await ir(0);
        await new Promise((r) => setTimeout(r, 1500));
      }
    })();
  }
  return {
    abrir: () => { manual = true; return ir(1); },
    cerrar: () => { manual = true; return ir(0); },
    alternar: () => { manual = true; return ir(abierto > 0.5 ? 0 : 1); },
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
  const curva = new THREE.CatmullRomCurve3(puntos.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const grupo = new THREE.Group();
  if (tubo) {
    const t = new THREE.Mesh(
      new THREE.TubeGeometry(curva, 120, grosor * 1.6, 12, false),
      material(c, { transparent: true, opacity: 0.18 }),
    );
    grupo.add(t);
  }
  const geo = new THREE.SphereGeometry(grosor, 10, 10);
  const mat = new THREE.MeshBasicMaterial({ color: color(c) });
  const bolitas = new THREE.InstancedMesh(geo, mat, cantidad);
  grupo.add(bolitas);
  const m = new THREE.Matrix4();
  esc.cada((t) => {
    for (let i = 0; i < cantidad; i++) {
      const u = (i / cantidad + t * velocidad) % 1;
      m.setPosition(curva.getPointAt(u));
      bolitas.setMatrixAt(i, m);
    }
    bolitas.instanceMatrix.needsUpdate = true;
  });
  esc.agregar(grupo);
  // Devuelve el Group (con .curva) para que agregarlo de nuevo no rompa nada.
  grupo.curva = curva;
  grupo.grupo = grupo;
  return grupo;
}

export function curva(puntos) {
  return new THREE.CatmullRomCurve3(puntos.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
}

export function tubo(puntos, radio = 0.1, c = "acento2", opciones = {}) {
  const m = new THREE.Mesh(new THREE.TubeGeometry(curva(puntos), 96, radio, 16, false), material(c, opciones));
  return m;
}

export { THREE };
