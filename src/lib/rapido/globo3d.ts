/**
 * Carril rápido · globo 3D imperativo (three.js), sin React en el cuadro a cuadro.
 *
 * Esfera azul hondo con halo menta tenue, gratícula blanca al 13 %, tierra en
 * puntos (máscara Natural Earth sobre esfera de Fibonacci, ver ./tierra.ts),
 * marcadores lima con anillo y arcos de círculo máximo punteados en lima,
 * elevados sobre la superficie. Las etiquetas son DOM proyectado (nítidas).
 *
 * Se crea una vez y queda montado: cuando llega el primer país ya hay contexto
 * WebGL, así el marcador sale en el cuadro siguiente.
 */

import * as THREE from "three";
import { TIERRA_B64, TIERRA_N } from "./tierra";

// three llega sin tipos en este repo (ver ./three.d.ts): los objetos 3D se tipan como O3.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type O3 = any;

export type PuntoGlobo = {
  /** Id estable del elemento (si cambia el lugar con el mismo id, se corrige). */
  id: string;
  nombre: string;
  lat: number;
  lon: number;
  /** performance.now() del momento en que llegó la palabra. */
  llego: number;
};

type Opciones = {
  /** Se llama en el primer cuadro en que se dibuja (o se corrige) un punto. */
  onDibujado?: (firma: string, ms: number) => void;
};

const LIMA = new THREE.Color("#d4ff3a");
const MENTA = new THREE.Color("#2effb0");
const HONDO = new THREE.Color("#062a4f");
const TINTA2 = new THREE.Color("#a3acba");
const D = Math.PI / 180;

function vec(lat: number, lon: number, r = 1) {
  const la = lat * D;
  const lo = lon * D;
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, -Math.cos(la) * Math.sin(lo) * r);
}

function slerp(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, t: number, ang: number) {
  if (ang < 1e-5) return new THREE.Vector3(a.x, a.y, a.z);
  const s = Math.sin(ang);
  const wa = Math.sin((1 - t) * ang) / s;
  const wb = Math.sin(t * ang) / s;
  return new THREE.Vector3(a.x * wa + b.x * wb, a.y * wa + b.y * wb, a.z * wa + b.z * wb);
}

const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const VERT_PUNTOS = `
uniform float uSize; uniform float uPR;
varying float vF;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normalize(position));
  vF = clamp(dot(n, normalize(-mv.xyz)), 0.0, 1.0);
  gl_PointSize = uSize * uPR * (4.6 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG_PUNTOS = `
uniform vec3 uColor; uniform float uAlpha; uniform float uFade;
varying float vF;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.28, d) * uAlpha * mix(1.0, 0.25 + 0.75 * vF, uFade);
  gl_FragColor = vec4(uColor, a);
}`;

function materialPuntos(color: O3, size: number, alpha: number, fade: number, pr: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color },
      uSize: { value: size },
      uPR: { value: pr },
      uAlpha: { value: alpha },
      uFade: { value: fade },
    },
    vertexShader: VERT_PUNTOS,
    fragmentShader: FRAG_PUNTOS,
    transparent: true,
    depthWrite: false,
  });
}

type Marcador = {
  p: PuntoGlobo;
  indice: number;
  grupo: O3;
  pulso: O3;
  nace: number;
  desde: O3;
  hacia: O3;
  mov: number;
  reportar: boolean;
  etiqueta: HTMLDivElement;
  num: HTMLSpanElement;
  nombre: HTMLSpanElement;
  dato: HTMLDivElement;
};

type Arco = {
  clave: string;
  puntos: O3;
  total: number;
  nace: number;
  cabeza: O3;
  ruta: O3[];
};

export class MotorGlobo {
  private contenedor: HTMLElement;
  private capaEtiquetas: HTMLDivElement;
  private renderer: O3;
  private escena = new THREE.Scene();
  private camara = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private tierra = new THREE.Group();
  private marcadores = new Map<string, Marcador>();
  private orden: string[] = [];
  private arcos = new Map<string, Arco>();
  private matPulso: O3;
  private geoPunto = new THREE.CircleGeometry(0.02, 28);
  private geoAnillo = new THREE.RingGeometry(0.034, 0.041, 56);
  private geoPulso = new THREE.RingGeometry(0.03, 0.035, 56);
  private geoCabeza = new THREE.SphereGeometry(0.014, 16, 12);
  private matLima = new THREE.MeshBasicMaterial({ color: LIMA });
  private matArco: O3;
  private matTierra: O3;
  private rx = 0.35;
  private ry = -0.6;
  private objX = 0.35;
  private objY = -0.6;
  private hayObjetivo = false;
  private raf = 0;
  private ultimo = performance.now();
  private ro: ResizeObserver;
  private ancho = 1;
  private alto = 1;
  private opciones: Opciones;
  private vivo = true;

  constructor(contenedor: HTMLElement, opciones: Opciones = {}) {
    this.contenedor = contenedor;
    this.opciones = opciones;
    const pr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(pr);
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement as HTMLCanvasElement;
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    contenedor.appendChild(canvas);

    this.capaEtiquetas = document.createElement("div");
    this.capaEtiquetas.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    contenedor.appendChild(this.capaEtiquetas);

    this.camara.position.set(0, 0, 4.7);
    this.escena.add(this.tierra);
    this.tierra.rotation.order = "XYZ";

    // Esfera: azul hondo con luz suave y borde menta.
    const esfera = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      new THREE.ShaderMaterial({
        uniforms: { uHondo: { value: HONDO }, uMenta: { value: MENTA } },
        vertexShader: `varying vec3 vN; varying vec3 vV;
          void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
          vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 uHondo; uniform vec3 uMenta; varying vec3 vN; varying vec3 vV;
          void main(){ float l = clamp(dot(vN, normalize(vec3(-0.45, 0.55, 0.75))), 0.0, 1.0);
          float f = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 2.6);
          vec3 c = uHondo * (0.75 + 1.25 * l) + uMenta * f * 0.22;
          gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    esfera.renderOrder = 0;
    this.tierra.add(esfera);

    // Halo menta tenue (cara trasera, aditivo).
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.22, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uMenta: { value: MENTA } },
        vertexShader: `varying vec3 vN; varying vec3 vV;
          void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
          vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 uMenta; varying vec3 vN; varying vec3 vV;
          void main(){ float i = pow(clamp(-dot(vN, vV), 0.0, 1.0), 3.6) * 0.3;
          gl_FragColor = vec4(uMenta, i); }`,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.escena.add(halo);

    // Gratícula cada 15°, blanca al 13 %.
    const seg: number[] = [];
    const push = (a: O3, b: O3) => seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (let lat = -75; lat <= 75; lat += 15)
      for (let lon = 0; lon < 360; lon += 3) push(vec(lat, lon, 1.002), vec(lat, lon + 3, 1.002));
    for (let lon = 0; lon < 360; lon += 15)
      for (let lat = -90; lat < 90; lat += 3) push(vec(lat, lon, 1.002), vec(lat + 3, lon, 1.002));
    const geoGrat = new THREE.BufferGeometry();
    geoGrat.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
    this.tierra.add(
      new THREE.LineSegments(
        geoGrat,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, depthWrite: false }),
      ),
    );

    // Tierra en puntos.
    const bits = Uint8Array.from(atob(TIERRA_B64), (c) => c.charCodeAt(0));
    const pos: number[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < TIERRA_N; i++) {
      if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
      const y = 1 - (2 * (i + 0.5)) / TIERRA_N;
      const lat = Math.asin(y) / D;
      const lon = (golden * i) / D;
      const v = vec(lat, lon, 1.004);
      pos.push(v.x, v.y, v.z);
    }
    const geoTierra = new THREE.BufferGeometry();
    geoTierra.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.matTierra = materialPuntos(TINTA2, 3.0, 0.8, 1, pr);
    this.tierra.add(new THREE.Points(geoTierra, this.matTierra));

    this.matArco = materialPuntos(LIMA, 4.2, 1, 0.35, pr);
    this.matPulso = new THREE.MeshBasicMaterial({ color: LIMA, transparent: true, opacity: 0.8, depthWrite: false });

    this.ro = new ResizeObserver(() => this.medir());
    this.ro.observe(contenedor);
    this.medir();
    this.raf = requestAnimationFrame(this.cuadro);
  }

  private medir() {
    const r = this.contenedor.getBoundingClientRect();
    this.ancho = Math.max(1, r.width);
    this.alto = Math.max(1, r.height);
    this.renderer.setSize(this.ancho, this.alto, false);
    const aspecto = this.ancho / this.alto;
    this.camara.aspect = aspecto;
    // El globo ocupa ~78 % del lado corto.
    const mitad = Math.tan(15 * D);
    const dist = 1 / (0.78 * mitad);
    this.camara.position.z = aspecto >= 1 ? dist : dist / aspecto;
    this.camara.updateProjectionMatrix();
  }

  /** Reemplaza la lista de puntos (recorrido en orden). Idempotente. */
  setPuntos(puntos: PuntoGlobo[]) {
    const ahora = performance.now();
    const vistos = new Set<string>();
    puntos.forEach((p, i) => {
      vistos.add(p.id);
      const m = this.marcadores.get(p.id);
      if (!m) {
        this.crearMarcador(p, i, ahora);
      } else {
        m.indice = i;
        m.num.textContent = String(i + 1).padStart(2, "0");
        if (m.p.nombre !== p.nombre || m.p.lat !== p.lat || m.p.lon !== p.lon) {
          // Corrección del parcial («Corea» → «Corea del Norte»): mismo marcador, se mueve.
          m.desde = m.grupo.position.clone();
          m.hacia = vec(p.lat, p.lon, 1.006);
          m.mov = ahora;
          m.nombre.textContent = p.nombre;
          m.p = p;
          m.reportar = true;
        }
      }
    });
    for (const [id, m] of this.marcadores) {
      if (vistos.has(id)) continue;
      this.tierra.remove(m.grupo);
      m.etiqueta.remove();
      this.marcadores.delete(id);
    }
    this.orden = puntos.map((p) => p.id);
    this.sincronizarArcos(ahora);

    // Objetivo de rotación: el último lugar, con un poco del anterior para ver el arco.
    const ult = puntos[puntos.length - 1];
    if (ult) {
      let foco = vec(ult.lat, ult.lon);
      const ant = puntos[puntos.length - 2];
      if (ant) {
        const a = vec(ant.lat, ant.lon);
        const ang = a.angleTo(foco);
        if (ang < 2.2) foco = slerp(foco, a, ang > 1.2 ? 0.15 : 0.3, ang).normalize();
      }
      const lat = Math.asin(foco.y) / D;
      const lon = Math.atan2(-foco.z, foco.x) / D;
      this.objX = Math.max(-0.6, Math.min(0.6, lat * D * 0.85));
      this.objY = -Math.PI / 2 - lon * D;
      this.hayObjetivo = true;
    } else {
      this.hayObjetivo = false;
    }
  }

  private crearMarcador(p: PuntoGlobo, indice: number, ahora: number) {
    const grupo = new THREE.Group();
    const pos = vec(p.lat, p.lon, 1.006);
    grupo.position.copy(pos);
    const punto = new THREE.Mesh(this.geoPunto, this.matLima);
    const anillo = new THREE.Mesh(this.geoAnillo, this.matLima);
    const pulso = new THREE.Mesh(this.geoPulso, this.matPulso.clone());
    grupo.add(punto, anillo, pulso);
    grupo.scale.setScalar(0.4);
    this.tierra.add(grupo);

    const etiqueta = document.createElement("div");
    etiqueta.style.cssText =
      "position:absolute;left:0;top:0;white-space:nowrap;opacity:0;transition:opacity 220ms ease;will-change:transform";
    const fila = document.createElement("div");
    fila.style.cssText = "display:flex;align-items:baseline;gap:.55em";
    const num = document.createElement("span");
    num.style.cssText = "font-family:var(--font-martian),monospace;font-size:.52em;letter-spacing:.06em;color:#d4ff3a";
    num.textContent = String(indice + 1).padStart(2, "0");
    const nombre = document.createElement("span");
    nombre.style.cssText =
      "font-family:var(--font-geologica),sans-serif;font-weight:500;color:#f3f6f8;letter-spacing:-.01em;text-shadow:0 1px 12px rgba(5,6,10,.9)";
    nombre.textContent = p.nombre;
    fila.append(num, nombre);
    const dato = document.createElement("div");
    dato.style.cssText =
      "font-family:var(--font-martian),monospace;font-size:.4em;letter-spacing:.06em;text-transform:uppercase;color:#a3acba;margin-top:.35em;padding-left:2.05em;text-shadow:0 1px 10px rgba(5,6,10,.9)";
    dato.textContent = "…";
    etiqueta.append(fila, dato);
    this.capaEtiquetas.appendChild(etiqueta);

    this.marcadores.set(p.id, {
      p,
      indice,
      grupo,
      pulso,
      nace: ahora,
      desde: pos.clone(),
      hacia: pos.clone(),
      mov: 0,
      reportar: true,
      etiqueta,
      num,
      nombre,
      dato,
    });
  }

  private sincronizarArcos(ahora: number) {
    const necesarias = new Set<string>();
    for (let i = 1; i < this.orden.length; i++) {
      const a = this.marcadores.get(this.orden[i - 1])!;
      const b = this.marcadores.get(this.orden[i])!;
      const clave = `${a.p.id}>${b.p.id}`;
      const firma = `${a.p.lat},${a.p.lon}>${b.p.lat},${b.p.lon}`;
      necesarias.add(clave);
      const previo = this.arcos.get(clave);
      if (previo && previo.clave === firma) continue;
      if (previo) this.quitarArco(clave);
      this.arcos.set(clave, this.crearArco(a.p, b.p, firma, previo ? ahora - 400 : ahora));
    }
    for (const clave of [...this.arcos.keys()]) if (!necesarias.has(clave)) this.quitarArco(clave);
  }

  private crearArco(a: PuntoGlobo, b: PuntoGlobo, firma: string, nace: number): Arco {
    const va = vec(a.lat, a.lon);
    const vb = vec(b.lat, b.lon);
    const ang = va.angleTo(vb);
    const alto = 0.04 + 0.2 * (ang / Math.PI);
    const largo = ang * (1 + alto);
    const n = Math.max(14, Math.floor(largo / 0.021));
    const ruta: O3[] = [];
    const pos: number[] = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const v = slerp(va, vb, t, ang).normalize().multiplyScalar(1.008 + alto * Math.sin(Math.PI * t));
      ruta.push(v);
      pos.push(v.x, v.y, v.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setDrawRange(0, 0);
    const puntos = new THREE.Points(geo, this.matArco);
    const cabeza = new THREE.Mesh(this.geoCabeza, this.matLima);
    cabeza.visible = false;
    this.tierra.add(puntos, cabeza);
    return { clave: firma, puntos, total: n + 1, nace, cabeza, ruta };
  }

  private quitarArco(clave: string) {
    const a = this.arcos.get(clave);
    if (!a) return;
    this.tierra.remove(a.puntos, a.cabeza);
    a.puntos.geometry.dispose();
    this.arcos.delete(clave);
  }

  private cuadro = (ahora: number) => {
    if (!this.vivo) return;
    this.raf = requestAnimationFrame(this.cuadro);
    const dt = Math.min(0.1, (ahora - this.ultimo) / 1000);
    this.ultimo = ahora;

    // Rotación: amortiguada hacia el último lugar; deriva lenta si no hay nada.
    if (!this.hayObjetivo) this.objY += dt * 0.09;
    const k = 1 - Math.exp(-dt * 4);
    let dy = this.objY - this.ry;
    dy = ((((dy + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    this.ry += dy * k;
    this.rx += (this.objX - this.rx) * k;
    const t = ahora / 1000;
    this.tierra.rotation.set(this.rx + Math.sin(t * 0.21) * 0.025, this.ry + Math.sin(t * 0.17) * 0.05, 0);

    // Marcadores.
    const normal = new THREE.Vector3();
    const zLocal = new THREE.Vector3(0, 0, 1);
    for (const m of this.marcadores.values()) {
      const e = clamp01((ahora - m.nace) / 520);
      if (m.mov) {
        const f = easeInOut(clamp01((ahora - m.mov) / 420));
        const v = m.desde.clone().lerp(m.hacia, f).normalize().multiplyScalar(1.006);
        m.grupo.position.copy(v);
        if (f >= 1) m.mov = 0;
      }
      normal.copy(m.grupo.position).normalize();
      m.grupo.quaternion.setFromUnitVectors(zLocal, normal);
      m.grupo.scale.setScalar(0.4 + 0.6 * easeOutBack(e));
      const ciclo = ((ahora - m.nace) % 1900) / 1900;
      m.pulso.scale.setScalar(1 + ciclo * 2.6);
      (m.pulso.material as O3).opacity = 0.75 * (1 - ciclo);
    }

    // Arcos: se dibujan desde el lugar anterior hacia el nuevo.
    for (const a of this.arcos.values()) {
      const f = easeInOut(clamp01((ahora - a.nace) / 950));
      const n = Math.max(1, Math.floor(a.total * f));
      a.puntos.geometry.setDrawRange(0, n);
      a.cabeza.visible = f > 0 && f < 1;
      if (a.cabeza.visible) a.cabeza.position.copy(a.ruta[Math.min(a.ruta.length - 1, n - 1)]);
    }

    this.renderer.render(this.escena, this.camara);

    // Etiquetas DOM proyectadas.
    this.tierra.updateMatrixWorld();
    const tam = Math.max(15, Math.min(30, this.alto * 0.03));
    const camDir = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (const m of this.marcadores.values()) {
      m.grupo.getWorldPosition(w);
      camDir.copy(this.camara.position).sub(w).normalize();
      const frente = w.clone().normalize().dot(camDir);
      const p = w.clone().project(this.camara);
      const x = (p.x * 0.5 + 0.5) * this.ancho;
      const y = (-p.y * 0.5 + 0.5) * this.alto;
      const visible = frente > 0.12;
      m.etiqueta.style.fontSize = `${tam}px`;
      m.etiqueta.style.transform = `translate(${(x + tam * 0.9).toFixed(1)}px, ${(y - tam * 0.95).toFixed(1)}px)`;
      const ultimo = m.indice === this.orden.length - 1;
      m.etiqueta.style.opacity = visible ? (ultimo ? "1" : "0.72") : "0";
      if (m.reportar) {
        m.reportar = false;
        const ms = Math.max(0, performance.now() - m.p.llego);
        m.dato.textContent = `${Math.round(ms)} ms desde la palabra`;
        this.opciones.onDibujado?.(`${m.p.id}:${m.p.nombre}`, ms);
      }
    }
  };

  destruir() {
    this.vivo = false;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.escena.traverse((o: O3) => {
      const mesh = o as O3;
      mesh.geometry?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.capaEtiquetas.remove();
  }
}
