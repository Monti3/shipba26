import { z } from "zod";
import { puntosNuevos } from "@/core/dominio/novedad";
import { puedeCrecer, type Pieza } from "./piezas";
import { estaCompleta, puedeAvanzar } from "./ritmo";

/* ------------------------------------------------------------------ */
/* Lectura del director (LG-27)                                         */
/* ------------------------------------------------------------------ */

export const TIPOS = [
  "concepto",
  "proceso",
  "mecanismo",
  "comparacion",
  "dato",
  "historia",
  "opinion",
] as const;
export type Tipo = (typeof TIPOS)[number];

/** Tipos que pueden pedir una slide rica (3D o 2D interactivo). */
export const TIPOS_RICOS: Tipo[] = ["proceso", "mecanismo", "comparacion", "dato", "concepto"];
export const CONFIANZA_MINIMA = 0.6;
/** Ventanas seguidas que tiene que sostenerse la explicación antes de generar la slide rica. */
export const VENTANAS_SEGUIDAS = 1;
const PUNTOS_MAX = 4;

export const LecturaSchema = z.object({
  tema: z.string(),
  tipo: z.enum(TIPOS),
  accion: z.enum(["seguir", "ampliar", "nueva"]),
  titulo: z.string(),
  idea: z.string(),
  // Si la IA se pasa de puntos, se recortan en vez de perder toda la lectura.
  puntos: z.array(z.string()).transform((p) => p.slice(0, 4)),
  dato: z.object({ valor: z.string(), etiqueta: z.string() }).nullable(),
  visual_rico: z.boolean(),
  visual_idea: z.string().nullable(),
  confianza: z.number().min(0).max(1),
});
export type Lectura = z.infer<typeof LecturaSchema>;

/* ------------------------------------------------------------------ */
/* Estado del lienzo                                                   */
/* ------------------------------------------------------------------ */

export type EstadoRica =
  | "no" // todavía no corresponde
  | "generando" // la IA está escribiendo el código
  | "probando" // el código corre oculto hasta confirmar que no rompe
  | "lista"
  | "fallo"; // falló dos veces: queda la slide base

export type Slide = {
  id: string;
  tema: string;
  tipo: Tipo;
  titulo: string;
  idea: string;
  puntos: string[];
  dato: { valor: string; etiqueta: string } | null;
  /** Sube con cada cambio de la slide base. */
  versionBase: number;
  rica: {
    estado: EstadoRica;
    html: string | null;
    visualIdea: string | null;
    intentos: number;
    version: number;
    error?: string;
    ms?: number;
    /** Cuántos puntos había al pedirla: los siguientes se suman sobre ella. */
    puntosAlPedir?: number;
    piezas?: Pieza[];
  };
  /** Ventanas seguidas en las que la explicación pidió un visual rico. */
  racha: number;
  /** Cuántas veces creció (ampliar). */
  ampliaciones: number;
  transcripcion: string;
  creadaEnMs: number;
  actualizadaEnMs: number;
};

export type EstadoLienzo = {
  slides: Record<string, Slide>;
  orden: string[];
  temas: string[];
  /** Slide actual: la que está explicando el speaker. */
  actual: string | null;
};

export const lienzoVacio = (): EstadoLienzo => ({
  slides: {},
  orden: [],
  temas: [],
  actual: null,
});

export type ResultadoLectura = {
  estado: EstadoLienzo;
  /** Qué pasó, para el registro. */
  efecto: "nada" | "nueva" | "ampliada";
  /** Si corresponde pedir la slide rica de esta slide. */
  pedirRica: string | null;
};

function normalizarTema(estado: EstadoLienzo, tema: string): string {
  const t = tema.trim() || "Charla";
  return estado.temas.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
}

export function esElegibleParaRica(l: Lectura): boolean {
  return sostieneExplicacion(l) && l.visual_rico;
}

/** La explicación sigue siendo de proceso/mecanismo/comparación con confianza suficiente. */
function sostieneExplicacion(l: Lectura): boolean {
  return TIPOS_RICOS.includes(l.tipo) && l.confianza >= CONFIANZA_MINIMA;
}

/**
 * Racha hacia la slide rica. Arranca cuando el director pide un visual rico; una vez
 * arrancada, cada lectura que sigue con la misma explicación (proceso/mecanismo/comparación,
 * confianza ≥ 0,7) suma aunque esa lectura puntual diga visual_rico: false. El modelo a
 * veces duda entre ventanas, y lo que importa es que la explicación se sostenga.
 */
function siguienteRacha(previa: number, l: Lectura): number {
  if (esElegibleParaRica(l)) return previa + 1;
  if (previa > 0 && sostieneExplicacion(l)) return previa + 1;
  return 0;
}

/** Con un 3D vivo entra más: cada punto nuevo se dibuja dentro de la escena. */
const maximoDePuntos = (s: Slide) => (puedeCrecer(s) ? PUNTOS_MAX + 2 : PUNTOS_MAX);

const textosDe = (s: Slide) => [s.titulo, s.idea, ...s.puntos];

/**
 * Aplica una lectura del director. Reglas de LG-27:
 * - «nueva» crea slide; «ampliar» hace crecer la actual (no la reemplaza); «seguir» no cambia nada visible.
 * - La slide rica solo se pide si la explicación es proceso/mecanismo/comparación con confianza ≥ 0,7
 *   durante VENTANAS_SEGUIDAS lecturas seguidas sobre la misma slide.
 */
export function aplicarLectura(
  previo: EstadoLienzo,
  l: Lectura,
  tMs: number,
  ventana: string,
): ResultadoLectura {
  const actual = previo.actual ? previo.slides[previo.actual] : null;

  if (l.accion === "nueva" || !actual) {
    const tema = normalizarTema(previo, l.tema);
    let id = `s${previo.orden.length + 1}`;
    while (previo.slides[id]) id += "b";
    const slide: Slide = {
      id,
      tema,
      tipo: l.tipo,
      titulo: l.titulo.trim() || "Idea",
      idea: l.idea.trim(),
      // La ventana trae los últimos 45 s: lo que ya se vio en las slides anteriores no se repite.
      puntos: puntosNuevos(l.puntos, previo.orden.slice(-4).flatMap((x) => textosDe(previo.slides[x]))).slice(0, PUNTOS_MAX),
      dato: l.dato,
      versionBase: 1,
      rica: { estado: "no", html: null, visualIdea: l.visual_idea, intentos: 0, version: 0 },
      // La explicación «se sostiene» aunque cambie de slide si sigue en el mismo tema.
      racha: siguienteRacha(actual && actual.tema === tema ? actual.racha : 0, l),
      ampliaciones: 0,
      transcripcion: ventana,
      creadaEnMs: tMs,
      actualizadaEnMs: tMs,
    };
    const estado: EstadoLienzo = {
      slides: { ...previo.slides, [id]: slide },
      orden: [...previo.orden, id],
      temas: previo.temas.includes(tema) ? previo.temas : [...previo.temas, tema],
      actual: id,
    };
    return { estado, efecto: "nueva", pedirRica: debePedirRica(slide) ? id : null };
  }

  // seguir / ampliar sobre la slide actual
  const racha = siguienteRacha(actual.racha, l);
  let slide: Slide = {
    ...actual,
    racha,
    // El dibujo depende del tipo: no salta de uno a otro, salvo que la idea pase a pedir un visual.
    tipo: !TIPOS_RICOS.includes(actual.tipo) && TIPOS_RICOS.includes(l.tipo) ? l.tipo : actual.tipo,
    rica: { ...actual.rica, visualIdea: l.visual_idea ?? actual.rica.visualIdea },
    transcripcion: unirTranscripcion(actual.transcripcion, ventana),
  };
  let efecto: ResultadoLectura["efecto"] = "nada";
  // Crecer es sumar algo: lo que ya está en pantalla no se reescribe con otras palabras.
  const agregados = puntosNuevos(l.puntos, textosDe(actual)).slice(0, Math.max(0, maximoDePuntos(actual) - actual.puntos.length));
  const traeDato = !!l.dato && l.dato.valor !== actual.dato?.valor;
  if (l.accion === "ampliar" && (agregados.length || traeDato)) {
    slide = {
      ...slide,
      puntos: [...actual.puntos, ...agregados],
      dato: traeDato ? l.dato : actual.dato,
      versionBase: slide.versionBase + 1,
      ampliaciones: slide.ampliaciones + 1,
      actualizadaEnMs: tMs,
    };
    efecto = "ampliada";
  }
  const estado = { ...previo, slides: { ...previo.slides, [slide.id]: slide } };
  return { estado, efecto, pedirRica: debePedirRica(slide) ? slide.id : null };
}

function debePedirRica(s: Slide): boolean {
  return s.racha >= VENTANAS_SEGUIDAS && s.rica.estado === "no";
}

/** Une ventanas solapadas sin repetir texto. */
function unirTranscripcion(previa: string, ventana: string): string {
  if (!previa) return ventana;
  if (ventana.includes(previa)) return ventana.slice(-4000);
  const cola = previa.slice(-200);
  const i = ventana.indexOf(cola);
  const nuevo = i >= 0 ? ventana.slice(i + cola.length) : ventana;
  return `${previa} ${nuevo}`.trim().slice(-4000);
}

export function actualizarRica(
  estado: EstadoLienzo,
  id: string,
  cambio: Partial<Slide["rica"]>,
): EstadoLienzo {
  const s = estado.slides[id];
  if (!s) return estado;
  return {
    ...estado,
    slides: { ...estado.slides, [id]: { ...s, rica: { ...s.rica, ...cambio } } },
  };
}

/* ------------------------------------------------------------------ */
/* Layout estable: cada tema es una fila; las slides van a la derecha   */
/* ------------------------------------------------------------------ */

export const SLIDE_W = 960;
export const SLIDE_H = 540;
const GAP_X = 160;
const GAP_Y = 240;

export function posiciones(estado: EstadoLienzo): Record<string, { x: number; y: number }> {
  const porTema = new Map<string, number>();
  const pos: Record<string, { x: number; y: number }> = {};
  for (const id of estado.orden) {
    const s = estado.slides[id];
    const fila = estado.temas.indexOf(s.tema);
    const col = porTema.get(s.tema) ?? 0;
    porTema.set(s.tema, col + 1);
    pos[id] = { x: col * (SLIDE_W + GAP_X), y: fila * (SLIDE_H + GAP_Y) };
  }
  return pos;
}

/** Resumen compacto para el director. */
export function resumenParaIA(estado: EstadoLienzo, tMs: number) {
  const actual = estado.actual ? estado.slides[estado.actual] : null;
  const anteriores = estado.orden.filter((id) => id !== estado.actual).slice(-3);
  const completa = !!actual && estaCompleta(actual, tMs, maximoDePuntos(actual));
  const reciente = !!actual && !puedeAvanzar(actual, tMs);
  return {
    indicaciones: [
      completa
        ? "La slide actual está COMPLETA: «ampliar» no está disponible. Si lo nuevo dice algo con contenido, accion es «nueva» aunque siga el mismo tema o recorrido: la slide es sobre ESO que acaba de decir (un objeto, un hecho, una cifra, una comparación), con título propio y concreto. Solo si es relleno, «seguir»."
        : actual && puedeCrecer(actual)
          ? "Hay un modelo 3D en pantalla que crece en vivo. Si el speaker nombra otra parte, paso, causa o efecto de lo mismo, «ampliar»: cada punto nuevo se dibuja como una pieza, así que nombrá UNA cosa concreta que se pueda ver. «nueva» solo si arrancó otra idea con peso propio."
        : reciente
          ? "La slide actual recién apareció y el público la está leyendo. Si lo nuevo se relaciona, «ampliar»: sumalo como un punto concreto. «nueva» solo si cambió por completo de tema."
          : "Juntá en la slide actual lo que sea parte de la misma idea (pasos, partes, ventajas de una misma cosa), con «ampliar». «nueva» solo si arrancó otra idea con peso propio.",
      "En una slide «nueva», idea y puntos hablan solo de la idea nueva: no repitas nada de ya_mostrado.",
      "Los puntos son contenido que el público se lleva. No anuncies la charla («vamos a hacer un recorrido», «en seis etapas», «empezamos por»).",
      "tema es el asunto de lo que se explica AHORA («Motores», «Bacterias»), no el lugar, el año ni la apertura de la charla. Si el de la slide actual ya no describe lo nuevo, cambialo.",
    ],
    ya_mostrado: anteriores.flatMap((id) => [estado.slides[id].idea, ...estado.slides[id].puntos]),
    temas: estado.temas,
    slides: estado.orden.slice(-12).map((id) => {
      const s = estado.slides[id];
      return { id, tema: s.tema, tipo: s.tipo, titulo: s.titulo };
    }),
    actual: actual
      ? {
          id: actual.id,
          tema: actual.tema,
          tipo: actual.tipo,
          titulo: actual.titulo,
          idea: actual.idea,
          puntos: actual.puntos,
          dato: actual.dato,
          tiene_visual_rico: actual.rica.estado !== "no",
          ya_pidio_visual_rico: actual.racha > 0,
          segundos_en_pantalla: Math.round((tMs - actual.creadaEnMs) / 1000),
          veces_ampliada: actual.ampliaciones,
          completa,
        }
      : null,
  };
}
