/**
 * Slides ricas escritas a mano con el kit. Sirven de ejemplo dentro del prompt
 * del artista y para la galería de desarrollo (/dev/slides).
 */

export const RICA_CAPAS = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Qué hay dentro de un transfer DTF', 'Cinco capas que se funden en la tela.');
const info = LG.nota('Tocá una capa.', { destacado: true });
const esc = LG.escena3d({ camara: [3, 2.4, 5], piso: true });
const capas = LG.capas([
  { nombre: 'Tela', color: 'hondo', alto: 0.22 },
  { nombre: 'Adhesivo', color: 'acento2', alto: 0.06 },
  { nombre: 'Tinta blanca', color: 'texto', alto: 0.05 },
  { nombre: 'Tinta color', color: 'cian', alto: 0.05 },
  { nombre: 'Film PET', color: 'texto', alto: 0.04, vidrio: true },
], { ancho: 2.6, fondo: 1.8 });
esc.agregar(capas);
LG.particulas(esc, { cantidad: 300, radio: 3 });
const ex = LG.explotar(capas, { factor: 3, auto: false });
const que = {
  'Tela': 'La prenda: algodón, poliéster o mezcla.',
  'Adhesivo': 'Polvo que se derrite con calor y pega.',
  'Tinta blanca': 'Base opaca para colores vivos en tela oscura.',
  'Tinta color': 'La imagen, impresa al revés.',
  'Film PET': 'Soporte que se despega al final.',
};
capas.children.forEach((c) => esc.tocar(c, () => { info.textContent = c.name + ': ' + que[c.name]; ex.abrir(); }));
LG.conmutador(['Armado', 'Explotado'], (p) => ex.fijar(p));
</script>`;

export const RICA_PASOS = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Del archivo a la remera', 'El proceso DTF en cuatro pasos.');
const info = LG.nota('');
const esc = LG.escena3d({ camara: [0, 2.2, 6], piso: true, autoRotar: false });
const que = [
  'La impresora pone color y blanco sobre el film.',
  'El polvo adhesivo se pega a la tinta húmeda.',
  'El horno derrite el polvo: queda un gel.',
  'Calor y presión transfieren todo a la tela.',
];
const calor = LG.onda(esc, [2.25, 0.05, 0], { color: 'coral', auto: false });
LG.pasos(esc, ['Imprimir', 'Empolvar', 'Curar', 'Prensar'], {
  formas: ['caja', 'esfera', 'cilindro', 'placa'],
  alCambiar: (i) => { info.textContent = que[i]; if (i === 3) calor.disparar(); },
});
LG.particulas(esc, { cantidad: 200, radio: 4, color: 'cian' });
</script>`;

export const RICA_BARRAS = `<script type="module">
import * as LG from 'lg-kit';
LG.titulo('¿Cuándo conviene DTF?', 'Costo por prenda según la tirada (ejemplo).');
const cifra = LG.cifra('DTF', 'conviene hasta ~150 prendas');
const esc = LG.escena3d({ camara: [2.5, 2.4, 6], piso: true, autoRotar: false });
const b = LG.barras(esc, [
  { etiqueta: 'DTF', valor: 3, color: 'acento' },
  { etiqueta: 'Serigrafía', valor: 8.8, color: 'cian' },
], { unidad: ' US$' });
LG.particulas(esc, { cantidad: 160, radio: 3.5 });
const costo = (n) => [3, Math.max(1.2, 40 / Math.sqrt(n) + 0.8)];
LG.controles([{ tipo: 'slider', etiqueta: 'Prendas', min: 10, max: 500, valor: 25, alCambiar: (n) => {
  const [dtf, seri] = costo(n);
  b.fijar(0, dtf); b.fijar(1, seri);
  cifra.el.textContent = dtf <= seri ? 'DTF' : 'Serigrafía';
} }]);
</script>`;

export const RICA_FLUJO_2D = `<style>
.carril{position:absolute;left:520px;right:72px;top:170px;display:grid;gap:18px}
.fila{display:flex;align-items:center;gap:18px;padding:18px 22px;border-radius:18px;border:1px solid var(--lg-linea);font-size:26px;font-weight:300;opacity:.35;transition:opacity .5s,border-color .5s,transform .5s}
.fila b{font:400 14px var(--lg-mono);color:var(--lg-t3)}
.fila.on{opacity:1;border-color:var(--acento);transform:translateX(-12px)}
</style>
<div class="carril"></div>
<script type="module">
import * as LG from 'lg-kit';
LG.titulo('Cómo viaja un pedido', 'De la web a tu casa.');
const pasos = ['Comprás en la web', 'Se imprime el transfer', 'Se prensa en la prenda', 'Sale el envío'];
const c = document.querySelector('.carril');
const filas = pasos.map((p, i) => { const d = document.createElement('div'); d.className = 'fila'; d.innerHTML = '<b>0' + (i + 1) + '</b>' + p; c.append(d); return d; });
LG.conmutador(['1', '2', '3', '4'], (p) => filas.forEach((f, i) => f.classList.toggle('on', Math.round(p) === i)));
LG.listo();
</script>`;

export const EJEMPLOS_RICAS = [
  { nombre: "Capas DTF (explotar + tocar)", html: RICA_CAPAS },
  { nombre: "Proceso en pasos 3D", html: RICA_PASOS },
  { nombre: "Comparación con slider", html: RICA_BARRAS },
  { nombre: "Proceso 2D (sin 3D)", html: RICA_FLUJO_2D },
];
