import { esElegibleParaRica, sostieneExplicacion, TIPOS_RICOS, VENTANAS_SEGUIDAS, type Lectura } from "./lectura";
import { puntosNuevos } from "./novedad";
import { POLITICA_LEGADA, type PoliticaLienzo } from "./politica";
import type { EstadoLienzo, Rica, Slide } from "./slide";

/** Tope de texto de charla que guarda cada slide (contexto para la capa rica). */
const MAX_TRANSCRIPCION = 4000;

const textosDe = (s: Slide) => [s.titulo, s.idea, ...s.puntos];

export type ResultadoLectura = {
  estado: EstadoLienzo;
  /** Qué pasó, para el registro. */
  efecto: "nada" | "nueva" | "ampliada";
  /** Si corresponde pedir la slide rica de esta slide. */
  pedirRica: string | null;
  /** La slide que quedó atrás cuando nació una nueva (ahí se corta el reel). */
  cerrada: Slide | null;
};

function normalizarTema(estado: EstadoLienzo, tema: string): string {
  const t = tema.trim() || "Charla";
  return estado.temas.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
}

/**
 * Racha hacia la slide rica. Arranca cuando el director pide un visual rico; una vez
 * arrancada, cada lectura que sostiene la explicación suma aunque esa lectura puntual
 * diga visual_rico: false (el modelo a veces duda entre ventanas).
 */
export function siguienteRacha(previa: number, l: Lectura): number {
  if (esElegibleParaRica(l)) return previa + 1;
  if (previa > 0 && sostieneExplicacion(l)) return previa + 1;
  return 0;
}

const debePedirRica = (s: Slide) => s.racha >= VENTANAS_SEGUIDAS && s.rica.estado === "no";

/** Une ventanas solapadas sin repetir texto. */
export function unirTranscripcion(previa: string, ventana: string): string {
  if (!previa) return ventana;
  if (ventana.includes(previa)) return ventana.slice(-MAX_TRANSCRIPCION);
  const cola = previa.slice(-200);
  const i = ventana.indexOf(cola);
  const nuevo = i >= 0 ? ventana.slice(i + cola.length) : ventana;
  return `${previa} ${nuevo}`.trim().slice(-MAX_TRANSCRIPCION);
}

/**
 * Aplica una lectura del director al tablero (reglas de LG-27):
 * - «nueva» crea slide; «ampliar» hace crecer la actual; «seguir» no cambia nada visible.
 * - La slide rica se pide cuando la explicación se sostiene VENTANAS_SEGUIDAS lecturas.
 * Función pura: mismo estado + misma lectura = mismo resultado.
 * La política (V1 legada por defecto, V2 en el ensayo) decide cómo crecen los puntos.
 */
export function aplicarLectura(
  previo: EstadoLienzo,
  l: Lectura,
  tMs: number,
  ventana: string,
  p: PoliticaLienzo = POLITICA_LEGADA,
): ResultadoLectura {
  const actual = previo.actual ? (previo.slides[previo.actual] ?? null) : null;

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
      // V2: la ventana trae los últimos 45 s; lo que ya se vio en las slides anteriores no se repite.
      puntos: (p.filtrarRepetidos
        ? puntosNuevos(l.puntos, previo.orden.slice(-4).flatMap((x) => textosDe(previo.slides[x])))
        : l.puntos
      ).slice(0, p.maxPuntos),
      dato: l.dato,
      ...(l.dibujo ? { dibujo: l.dibujo } : {}),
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
    return { estado, efecto: "nueva", pedirRica: debePedirRica(slide) ? id : null, cerrada: actual };
  }

  let slide: Slide = {
    ...actual,
    racha: siguienteRacha(actual.racha, l),
    // V2: el dibujo depende del tipo; no salta de uno a otro, salvo que la idea pase a pedir un visual.
    tipo: !p.tipoEstable || (!TIPOS_RICOS.includes(actual.tipo) && TIPOS_RICOS.includes(l.tipo)) ? l.tipo : actual.tipo,
    rica: { ...actual.rica, visualIdea: l.visual_idea ?? actual.rica.visualIdea },
    transcripcion: unirTranscripcion(actual.transcripcion, ventana),
  };
  let efecto: ResultadoLectura["efecto"] = "nada";
  if (l.accion === "ampliar" && p.ampliarSoloConNovedad) {
    // V2: crecer es sumar algo; lo que ya está en pantalla no se reescribe con otras palabras.
    const agregados = puntosNuevos(l.puntos, textosDe(actual)).slice(0, Math.max(0, p.maxPuntos - actual.puntos.length));
    const traeDato = !!l.dato && l.dato.valor !== actual.dato?.valor;
    if (agregados.length || traeDato) {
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
  } else if (l.accion === "ampliar") {
    slide = {
      ...slide,
      titulo: l.titulo.trim() || slide.titulo,
      idea: l.idea.trim() || slide.idea,
      puntos: l.puntos.length ? l.puntos.slice(0, p.maxPuntos) : slide.puntos,
      dato: l.dato ?? slide.dato,
      versionBase: slide.versionBase + 1,
      ampliaciones: slide.ampliaciones + 1,
      actualizadaEnMs: tMs,
    };
    efecto = "ampliada";
  }
  const estado = { ...previo, slides: { ...previo.slides, [slide.id]: slide } };
  return { estado, efecto, pedirRica: debePedirRica(slide) ? slide.id : null, cerrada: null };
}

export function actualizarRica(estado: EstadoLienzo, id: string, cambio: Partial<Rica>): EstadoLienzo {
  const s = estado.slides[id];
  if (!s) return estado;
  return { ...estado, slides: { ...estado.slides, [id]: { ...s, rica: { ...s.rica, ...cambio } } } };
}
