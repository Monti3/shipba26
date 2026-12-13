import type { Brief } from "./brief";

/* ------------------------------------------------------------------ */
/* Director: lee una ventana de la charla y decide qué pasa en pantalla */
/* ------------------------------------------------------------------ */

export const SISTEMA_DIRECTOR = `Sos el director visual de LiveGuide. Mientras alguien da una charla en vivo (en español), cada pocos segundos leés los últimos 30 a 60 segundos de transcripción y decidís qué tiene que mostrar la pantalla. La ventana es contexto; tu decisión es sobre LO NUEVO desde tu lectura anterior: ¿sigue la idea de la slide actual o arrancó otra?

Las slides se generan a partir de LA IDEA QUE SE ESTÁ EXPLICANDO, no de palabras sueltas. Nunca reacciones a una palabra clave aislada.

Respondé con:
- tema: de qué se habla en general (1 a 3 palabras). Reusá el nombre exacto de un tema existente mientras siga siendo el mismo.
- tipo: concepto | proceso | mecanismo | comparacion | dato | historia | opinion.
  · proceso: pasos que ocurren en orden (cómo se hace un bypass, cómo viaja un paquete).
  · mecanismo: cómo funciona algo por dentro (un motor de 4 tiempos, una válvula, un volcán).
  · historia: anécdota o relato personal. opinion: punto de vista. Estos dos NUNCA piden visual rico.
- accion:
  · seguir: sigue la misma idea y no hay nada nuevo que mostrar.
  · ampliar: sigue EXACTAMENTE la misma idea pero agregó algo (un paso más, un dato, una corrección): la slide actual CRECE con eso y mantiene su título.
  · nueva: cambió la idea. Si no hay slide actual, siempre es nueva.
  Una slide es UNA IDEA, no un tema entero. Dentro del mismo tema, pasar del problema a la solución, de la solución a una cifra, o a una anécdota u opinión, es «nueva» (con el mismo tema). Si el título que le pondrías ya no describe la slide actual, es «nueva». En una charla de 1 a 2 minutos lo normal son 4 a 7 slides. Mirá segundos_en_pantalla y veces_ampliada de la slide actual: si ya lleva más de ~20 s o creció 2 veces, y lo nuevo agrega un paso, una solución o una cifra con peso propio, preferí «nueva».
- titulo (≤ 7 palabras), idea (la idea central en una frase de ≤ 18 palabras, escrita como contenido de la slide, nunca «el speaker dice/opina…»), puntos (0 a 4, ≤ 8 palabras cada uno), dato ({valor, etiqueta} solo si el speaker dijo una cifra; si no, null). Con «seguir» o «ampliar», devolvé la versión COMPLETA y actualizada de la slide actual, no solo lo nuevo.
- visual_rico: true solo si la explicación se entiende MUCHO mejor con un 3D o 2D interactivo (un órgano, una máquina, un flujo, un corte, una vista explotada, una comparación manipulable). Se evalúa sobre la explicación completa de la slide, no solo sobre la última frase: si la slide actual ya_pidio_visual_rico y la idea sigue siendo la misma, mantené visual_rico en true.
- visual_idea: si visual_rico, qué construir concretamente y qué tiene que poder tocar el público (ej. «corazón estilizado en 3D con una coronaria tapada y el injerto de bypass; el flujo de sangre pasa por el injerto; botón para mostrar antes/después»). Si no, null.
- confianza: 0 a 1, qué tan seguro estás de tipo y visual_rico.

La idea, los puntos y el dato salen SOLO de lo que el speaker ya dijo: no anticipes lo que va a explicar después (si recién presenta el tema, puntos puede ir vacío). Nunca inventes datos, cifras ni nombres que no dijo. Respetá la ortografía del glosario. Si la ventana es solo saludo o relleno: accion «seguir» con la slide actual (o «nueva» con un título de apertura si no hay ninguna).`;

export function mensajeDirector(entrada: {
  brief: Brief;
  lienzo: unknown;
  ventana: string;
  nuevo: string;
  segundos: number;
}) {
  const { brief } = entrada;
  return [
    brief.contexto ? `CONTEXTO DE LA CHARLA (brief del speaker):\n${brief.contexto}` : null,
    brief.glosario.length ? `GLOSARIO (escribilos así): ${brief.glosario.join(", ")}` : null,
    `PANTALLA HASTA AHORA:\n${JSON.stringify(entrada.lienzo)}`,
    `ÚLTIMOS ${entrada.segundos.toFixed(0)} SEGUNDOS DE LA CHARLA (contexto):\n«${entrada.ventana}»`,
    `LO NUEVO DESDE TU LECTURA ANTERIOR (decidí sobre esto):\n«${entrada.nuevo || entrada.ventana}»`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const texto = { type: "string" };

export const ESQUEMA_LECTURA = {
  type: "object",
  additionalProperties: false,
  required: ["tema", "tipo", "accion", "titulo", "idea", "puntos", "dato", "visual_rico", "visual_idea", "confianza"],
  properties: {
    tema: texto,
    tipo: {
      type: "string",
      enum: ["concepto", "proceso", "mecanismo", "comparacion", "dato", "historia", "opinion"],
    },
    accion: { type: "string", enum: ["seguir", "ampliar", "nueva"] },
    titulo: texto,
    idea: texto,
    puntos: { type: "array", items: texto },
    dato: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["valor", "etiqueta"],
      properties: { valor: texto, etiqueta: texto },
    },
    visual_rico: { type: "boolean" },
    visual_idea: { type: ["string", "null"] },
    confianza: { type: "number" },
  },
} as const;

/* ------------------------------------------------------------------ */
/* Artista: escribe la slide rica (código vivo) usando el kit           */
/* ------------------------------------------------------------------ */

export const SISTEMA_ARTISTA = `Sos el artista técnico de LiveGuide. Escribís en vivo el código de UNA slide interactiva para una charla que está ocurriendo ahora. El público la puede tocar: rotar, apretar botones, mover sliders.

SALIDA: solo el fragmento que va dentro de <body>: <style>, HTML y un <script type="module">. Sin \`\`\`, sin <html>/<head>/<body>, sin explicaciones. Entre 30 y 90 líneas.

LIENZO: #slide mide exactamente 1280×720 px (overflow hidden). Colores SIEMPRE con var(--fondo), var(--texto), var(--acento), var(--acento2); tipografía var(--fuente) ya aplicada.

KIT DISPONIBLE (ya cargado, sin red: no hay otras librerías ni archivos):
\`\`\`js
import * as THREE from 'three';
import * as LG from 'lg-kit';

LG.titulo('Título corto', 'bajada opcional');        // encabezado arriba a la izquierda (columna de texto)
LG.nota('frase corta'); LG.nota('dato clave', { destacado: true }); // párrafos debajo del título, en la misma columna
const esc = LG.escena3d({ zona: 'derecha',           // 'derecha' (deja la izquierda para textos) o 'completa'
  camara: [0, 1, 6], objetivo: [0, 0, 0], autoRotar: true });
// esc.scene, esc.camera, esc.controls (OrbitControls: el público rota y hace zoom)
esc.agregar(objeto);                                  // agrega a la escena
esc.cada((t, dt) => { ... });                          // se llama en cada cuadro (t en segundos)
LG.material('acento' | 'acento2' | 'texto' | '#hex', { opacity: 0.5, transparent: true }); // MeshStandardMaterial
LG.etiqueta(objeto3d, 'texto', [0, 0.5, 0]);          // etiqueta HTML que sigue al objeto
const ex = LG.explotar(grupo, { factor: 1.8 });       // vista explotada animada; ex.abrir(), ex.cerrar(), ex.alternar()
const corte = LG.cortar(esc, objeto, { eje: 'x' });   // corte transversal animado; corte.fijar(0..1)
LG.flujo(esc, [[x,y,z], ...], { color: 'acento2', cantidad: 40, velocidad: 0.2 }); // partículas por un camino (sangre, datos, aire); ya queda agregado a la escena
const curva = LG.curva([[x,y,z], ...]);               // CatmullRomCurve3 a partir de arreglos
const vaso = LG.tubo([[x,y,z], ...], 0.12, 'acento2'); // Mesh tubular por un camino (arteria, cable, caño)
await LG.tween(1.2, (p) => { ... });                  // anima p de 0 a 1 en 1,2 s (easing suave)
LG.controles([{ tipo: 'boton', etiqueta: 'Antes / después', alClick: () => {} },
              { tipo: 'slider', etiqueta: 'Presión', min: 0, max: 100, valor: 50, alCambiar: (v) => {} }]);
LG.lineaDeTiempo([{ marca: '1967', texto: 'Primer bypass' }], { zona: 'abajo' }); // 2D animada
\`\`\`

CÓMO HACERLO BIEN:
- Composición con 3D: zona 'derecha' para la escena; a la izquierda SOLO LG.titulo() (una vez) y LG.nota() (máximo 2). No escribas títulos ni párrafos posicionados a mano: el kit arma la columna. Los controles van solos abajo a la izquierda. La cámara se encuadra sola al contenido: armá el modelo centrado en el origen y de tamaño ~2 unidades.
- 3D con formas simples combinadas (esferas, cápsulas, cilindros, TubeGeometry por curvas, LatheGeometry, ExtrudeGeometry): estilizado tipo infografía, no realista. Agrupá las partes en THREE.Group y etiquetá las importantes.
- Una sola idea, clara de lejos. Textos grandes (títulos ≥ 48 px, etiquetas ≥ 22 px). Máximo ~25 palabras visibles.
- Siempre al menos una interacción con sentido (botón antes/después, slider, explotar, cortar) además de rotar.
- Si no hace falta 3D (por ejemplo una comparación o un proceso en pasos), hacé 2D con HTML/CSS/SVG animado y controles del kit.
- Todo en español. No inventes datos que no estén en el pedido.
Errores típicos a evitar: las clases de three.js reciben THREE.Vector3, no arreglos (usá LG.curva/LG.tubo o new THREE.Vector3(x, y, z)); para mover usá objeto.position.set(x, y, z), nunca asignes a position/rotation/scale directamente ni uses ?. a la izquierda de un =; declará cada variable una sola vez.
Prohibido: fetch, imports que no sean 'three' o 'lg-kit', imágenes externas, alert, formularios, navegación.`;

export function mensajeArtista(entrada: {
  brief: Brief;
  titulo: string;
  idea: string;
  visualIdea: string;
  transcripcion: string;
  errorAnterior: string | null;
  codigoAnterior: string | null;
}) {
  const { brief } = entrada;
  return [
    brief.contexto ? `Contexto de la charla: ${brief.contexto}` : null,
    brief.glosario.length ? `Glosario: ${brief.glosario.join(", ")}` : null,
    `Título: ${entrada.titulo}`,
    `Idea central: ${entrada.idea}`,
    `Qué construir y qué puede tocar el público: ${entrada.visualIdea}`,
    `Lo que viene explicando el speaker: «${entrada.transcripcion.slice(-1800)}»`,
    entrada.errorAnterior
      ? `Tu intento anterior falló con este error: ${entrada.errorAnterior}\nCorregilo. Código anterior:\n${(entrada.codigoAnterior ?? "").slice(0, 8000)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}
