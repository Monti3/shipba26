import type { EstadoLienzo, Lectura } from "./lienzo";

/**
 * Modo simulado (sin IA): sirve para probar la interfaz y el kit sin claves ni red.
 * NO es lo que se muestra en la demo: las decisiones son heurísticas simples.
 */
export function leerSimulado(estado: EstadoLienzo, ventana: string): Lectura {
  const actual = estado.actual ? estado.slides[estado.actual] : null;
  const ultimas = ventana.split(/(?<=[.?!])\s+/).slice(-2).join(" ");
  const palabras = ultimas.split(/\s+/).filter(Boolean);
  const mecanismo = /\b(funciona|coraz[oó]n|arteria|motor|v[aá]lvula|flujo|sangre|pist[oó]n)\b/i.test(ventana);
  const nueva = !actual || /\b(ahora|otro tema|pasemos|segundo)\b/i.test(ultimas) || Math.random() < 0.35;
  return {
    tema: mecanismo ? "Cómo funciona" : "Charla",
    tipo: mecanismo ? "mecanismo" : "concepto",
    accion: nueva ? "nueva" : "ampliar",
    titulo: palabras.slice(0, 5).join(" ").replace(/[,.;:]$/, "") || "Idea",
    idea: palabras.slice(5, 20).join(" "),
    puntos: [],
    dato: null,
    visual_rico: mecanismo,
    visual_idea: mecanismo ? "Demo 3D del kit (simulado)" : null,
    confianza: mecanismo ? 0.8 : 0.4,
  };
}

/** Slide rica de prueba: ejercita escena3d, explotar, flujo, etiquetas y controles del kit. */
export const RICA_SIMULADA = `<script type="module">
import * as THREE from 'three';
import * as LG from 'lg-kit';
LG.titulo('Kit 3D de prueba', 'Rotalo con el mouse');
LG.nota('Modo simulado: prueba del kit (3D, vista explotada, flujo y controles).');
const esc = LG.escena3d({ zona: 'derecha', camara: [0, 1.2, 7] });
const g = new THREE.Group();
const a = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), LG.material('acento'));
a.position.set(-0.55, 0.2, 0);
const b = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), LG.material('acento'));
b.position.set(0.55, 0.2, 0);
const c = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2, 48), LG.material('acento'));
c.rotation.z = Math.PI; c.position.set(0, -1.1, 0);
g.add(a, b, c);
esc.agregar(g);
LG.etiqueta(a, 'Parte A', [0, 1.2, 0]);
LG.etiqueta(c, 'Parte C', [0, -1.3, 0]);
const ex = LG.explotar(g, { factor: 1.6 });
LG.flujo(esc, [[-2.5, 1.8, 0.5], [-1, 2.2, 1], [0.5, 1.4, 1.2], [1.6, 0, 1], [0.4, -2, 0.8]], { cantidad: 30 });
LG.controles([{ tipo: 'boton', etiqueta: 'Explotar / armar', alClick: () => ex.alternar() }]);
</script>`;


/** Pieza de prueba para el modo simulado: una esfera conectada al modelo, cada vez de otro lado. */
export const piezaSimulada = (texto: string, n: number) => `const lado = ${n % 2 ? -1 : 1};
const x = caja.centro[0] + lado * (caja.radio * 0.9 + 0.5), y = caja.centro[1] + ${n < 2 ? 0.8 : -0.9};
const p = LG.pieza('icosaedro', { tam: [0.4], color: 'cian', pos: [x, y, 0], borde: true });
LG.etiqueta(p, ${JSON.stringify(texto.split(/\s+/).slice(0, 4).join(" "))}, [0, 0.65, 0], { color: 'cian' });
esc.agregar(p);
LG.flujo(esc, [[x, y, 0], [(x + caja.centro[0]) / 2, y + 0.4, 0.4], caja.centro], { color: 'cian', cantidad: 16 });
esc.cada((t) => { p.rotation.y = t; });`;
