/**
 * Slides ricas escritas a mano con el kit. Muestran PATRONES reutilizables
 * (metáfora, proceso, comparación, causa-efecto, parte de un todo) con textos
 * genéricos de charla: no son un tema. Sirven de ejemplo dentro del prompt del
 * artista y para la galería de desarrollo (/dev/slides).
 */

/** Idea abstracta → metáfora visual: piezas sueltas que, juntas, forman una estructura. */
export const RICA_METAFORA = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Juntos pesa más', 'El valor está en cómo se conectan las partes.');
const info = LG.nota('Tocá una pieza.', { destacado: true });
const esc = LG.escena3d({ camara: [3, 3.4, 6], piso: true });
const roles = ['Idea', 'Datos', 'Diseño', 'Código', 'Ventas', 'Soporte'];
const piezas = roles.map((r, i) => {
  const a = (i / roles.length) * Math.PI * 2;
  const p = LG.pieza('icosaedro', { tam: [0.32], color: i % 2 ? 'acento2' : 'cian', borde: true });
  const rad = [1.9, 0.8, 1.6, 0.6, 2, 1.2][i], alt = [1, -0.8, 0.4, -1.1, 0.7, -0.3][i];
  p.userData = { suelta: [Math.cos(a + i) * rad, alt, Math.sin(a + i) * rad], junta: [Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8] };
  LG.etiqueta(p, r, [0, 0.5, 0]);
  esc.tocar(p, () => { info.textContent = r + ': sola no alcanza.'; });
  return esc.agregar(p);
});
const nucleo = esc.agregar(LG.pieza('esfera', { tam: [0.35], mat: LG.brillo('acento') }));
const lazos = esc.agregar(LG.pieza('anillo', { tam: [1.8, 0.012], mat: LG.brillo('acento'), rot: [Math.PI / 2, 0, 0] }));
LG.conmutador(['Por separado', 'Juntos'], (p) => {
  for (const s of piezas) {
    const [a, b] = [s.userData.suelta, s.userData.junta];
    s.position.set(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p);
  }
  nucleo.scale.setScalar(0.2 + 0.6 * p);
  lazos.scale.setScalar(Math.max(0.01, p));
});
esc.cada((t) => piezas.forEach((s, i) => (s.rotation.y = t * 0.6 + i)));
</script>`;

/** Proceso genérico en pasos, con flujo entre estaciones. */
export const RICA_PROCESO = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('De la idea al lanzamiento', 'Cuatro pasos que se repiten.');
const info = LG.nota('');
const esc = LG.escena3d({ camara: [0, 2.2, 6], piso: true, autoRotar: false });
const que = [
  'Una hipótesis clara de qué problema resolvés.',
  'La versión más chica que se pueda probar.',
  'Gente real usándolo: medís, no opinás.',
  'Sale lo que funcionó; lo demás vuelve al paso 1.',
];
LG.pasos(esc, ['Idea', 'Prototipo', 'Prueba', 'Lanzamiento'], {
  formas: ['icosaedro', 'caja', 'esfera', 'cono'],
  alCambiar: (i) => { info.textContent = que[i]; },
});
</script>`;

/** Comparación manipulable: un slider cambia el escenario y las barras responden. */
export const RICA_COMPARACION = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('¿A mano o automático?', 'Horas por mes según el volumen (ejemplo).');
const gana = LG.cifra('A mano', 'conviene con poco volumen');
const esc = LG.escena3d({ camara: [2.5, 2.4, 6], piso: true, autoRotar: false });
const horas = (n) => [n * 0.5, 20 + n * 0.05];
const b = LG.barras(esc, [
  { etiqueta: 'A mano', valor: horas(20)[0], color: 'acento' },
  { etiqueta: 'Automático', valor: horas(20)[1], color: 'cian' },
], { unidad: ' h' });
LG.controles([{ tipo: 'slider', etiqueta: 'Tareas por mes', min: 10, max: 200, valor: 20, alCambiar: (n) => {
  const [mano, auto] = horas(n);
  b.fijar(0, mano); b.fijar(1, auto);
  gana.el.textContent = mano <= auto ? 'A mano' : 'Automático';
} }]);
</script>`;

/** Causa y efecto: mover la causa cambia el efecto en vivo (velocidad del flujo + obstáculo). */
export const RICA_CAUSA = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Menos fricción, más flujo', 'Cada traba frena todo lo que viene detrás.');
const c = LG.cifra('64%', 'del flujo pasa');
const esc = LG.escena3d({ camara: [0, 1.6, 6], autoRotar: false });
const camino = [[-2.6, 0, 0], [-1, 0.25, 0], [0, 0, 0], [1, -0.25, 0], [2.6, 0, 0]];
const f = LG.flujo(esc, camino, { cantidad: 60, velocidad: 0.25, grosor: 0.06 });
const traba = esc.agregar(LG.pieza('caja', { tam: [0.18, 0.6, 0.6], color: 'coral', borde: true }));
const aplicar = (v) => {
  f.velocidad(0.25 * (1 - v / 110));
  traba.scale.set(1, 0.05 + v / 100, 0.05 + v / 100);
  c.el.textContent = Math.round(100 - v * 0.9) + '%';
};
LG.controles([{ tipo: 'slider', etiqueta: 'Fricción', min: 0, max: 100, valor: 40, unidad: ' %', alCambiar: aplicar }]);
aplicar(40);
</script>`;

/** Parte de un todo: una grilla de 100 unidades que se encienden según la proporción. */
export const RICA_PROPORCION = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Una de cada cuatro', 'La proporción, a escala humana (ejemplo).');
const c = LG.cifra('25%', 'del total');
const esc = LG.escena3d({ camara: [0, 5, 5], piso: true, autoRotar: false });
const cubos = [];
for (let i = 0; i < 100; i++) cubos.push(esc.agregar(LG.pieza('caja', { tam: [0.2, 0.2, 0.2], color: 'texto3', pos: [(i % 10) * 0.28 - 1.26, 0.1, Math.floor(i / 10) * 0.28 - 1.26] })));
const pintar = (n) => cubos.forEach((q, i) => {
  q.material.color.set(i < n ? '#D4FF3A' : '#2A2F3A');
  q.scale.y = i < n ? 2 : 1;
  q.position.y = i < n ? 0.2 : 0.1;
});
LG.tween(1.6, (p) => pintar(Math.round(25 * p)));
LG.controles([{ tipo: 'slider', etiqueta: 'Proporción', min: 0, max: 100, valor: 25, paso: 1, unidad: ' %', alCambiar: (v) => { pintar(v); c.el.textContent = v + '%'; } }]);
</script>`;

/** 2D sin escena: una secuencia que se recorre con un selector. */
export const RICA_2D = `<style>
.carril{position:absolute;left:520px;right:72px;top:170px;display:grid;gap:18px}
.fila{display:flex;align-items:center;gap:18px;padding:18px 22px;border-radius:18px;border:1px solid var(--lg-linea);font-size:26px;font-weight:300;opacity:.35;transition:opacity .5s,border-color .5s,transform .5s}
.fila b{font:400 14px var(--lg-mono);color:var(--lg-t3)}
.fila.on{opacity:1;border-color:var(--acento);transform:translateX(-12px)}
</style>
<div class="carril"></div>
<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Cómo se toma una decisión', 'Del ruido a la acción.');
const pasos = ['Juntar lo que sabemos', 'Separar hechos de opiniones', 'Elegir con un criterio', 'Revisar en un mes'];
const c = document.querySelector('.carril');
const filas = pasos.map((p, i) => { const d = document.createElement('div'); d.className = 'fila'; d.innerHTML = '<b>0' + (i + 1) + '</b>' + p; c.append(d); return d; });
LG.conmutador(['1', '2', '3', '4'], (p) => filas.forEach((f, i) => f.classList.toggle('on', Math.round(p) === i)));
</script>`;

export const EJEMPLOS_RICAS = [
  { nombre: "Metáfora (idea abstracta)", html: RICA_METAFORA },
  { nombre: "Proceso en pasos 3D", html: RICA_PROCESO },
  { nombre: "Comparación con slider", html: RICA_COMPARACION },
  { nombre: "Causa y efecto", html: RICA_CAUSA },
  { nombre: "Parte de un todo", html: RICA_PROPORCION },
  { nombre: "Secuencia 2D (sin 3D)", html: RICA_2D },
];
