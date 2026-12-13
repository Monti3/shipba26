/**
 * Carril rápido · extractor en español (es-AR) sobre texto en vivo.
 *
 * Sin LLM y sin red: normaliza el habla, tokeniza y detecta datos concretos
 * (lugares de un diccionario propio, cantidades con unidad, años, pasos) y
 * los agrupa en «escenas», una por pieza visual. Alineado con el catálogo de
 * docs/taxonomia-charlas.md: Cifra grande (P-01), Comparación (P-05), Línea de
 * tiempo (P-06), Pasos (P-07) y Globo (P-08). Corre en ~1–3 ms por llamada.
 *
 * Reglas que respeta (§0 de la taxonomía):
 *  - Dato o nada: sin número + unidad/objeto, año, lugar o lista, calla.
 *  - Una pieza por idea, que crece: datos del mismo tipo seguidos se suman.
 *  - El habla se corrige: «perdón», «digo», «mejor dicho»… reemplazan el
 *    último valor del mismo tipo (mismo id, guarda el valor anterior).
 *  - Respeta la duda: «casi», «unos», «más o menos», «y pico» → aprox.
 *  - No dibuja lo negado ni lo hipotético («no son 30», «si fueran 100»).
 *  - Contraejemplos: «artículo 14», «ruta 9», «iPhone 15», «una vez»…
 *
 * Idempotente con parciales: ids ordinales por tipo («lugar-2» = el tercer
 * lugar nombrado). Si «Corea» pasa a «Corea del Sur», el id es el mismo y la
 * vista corrige ese elemento en lugar de duplicarlo.
 *
 * Normalizador es-AR (§4): cardinales con palabras («ciento sesenta», «dos
 * coma cinco», «uno coma seis uno ocho»), «medio millón», «docena», jerga
 * («lucas», «palos», «gambas», «mangos»; la moneda se hereda del contexto),
 * fracciones y «k de cada N» (en %), años de dos cifras («en el ochenta y
 * seis»), períodos («por mes», «km/h»), elipsis («el A un 3 %, el B un cinco»)
 * y contraejemplos de discurso («cien por ciento seguro», «en dos minutos termino»).
 *
 * Extensible: registrarDetector() suma escenas nuevas sin tocar este núcleo.
 * Las del catálogo (Variación, Proporción, Monto, Mercado, Embudo…) están en
 * ./detectores.ts; las piezas visuales se registran aparte
 * (src/components/rapido/piezas.tsx).
 */

import { LUGARES, MAX_PALABRAS_LUGAR, normalizar, type Lugar } from "./lugares";

// ---------------------------------------------------------------- tipos

type ItemBase = {
  id: string;
  /** Índice del token donde empieza. */
  pos: number;
  /** Vino del parcial (todavía puede cambiar); false = ya está en el final. */
  provisional: boolean;
  /** Índice del primer token después del dato (para detectores). */
  hasta?: number;
};

export type ItemLugar = ItemBase & { tipo: "lugar"; lugar: Lugar };

export type ItemMagnitud = ItemBase & {
  tipo: "magnitud";
  /** Valor tal como se dijo, sin la escala: 2,5 en «2,5 millones». */
  valor: number;
  decimales: number;
  /** «mil», «millones»… o null. */
  escala: string | null;
  /** Multiplicador de la escala (1e6 para «millones»). */
  factor: number;
  /** Unidad para mostrar: «°», «%», «cm», «US$», «s», «clientes»… */
  unidad: string;
  /** La moneda va antes del número («US$ 300»). */
  unidadAntes: boolean;
  /** Familia comparable: «temperatura», «porcentaje», «dinero:US$», «cosa:clientes»… */
  familia: string;
  /** Contexto corto: «se cocina», «una hoja». */
  etiqueta: string;
  /** «casi», «unos», «y pico»: la pieza muestra «~». */
  aprox: boolean;
  /** Si corrige un valor anterior («perdón, 160»): el valor viejo (con escala). */
  corrigeA: number | null;
  /** Período dicho: «por mes», «al año», «por hora» → «mes», «año», «hora». */
  periodo?: string | null;
  /**
   * Cómo se dijo un porcentaje: «30 %» (pct), «un cuarto» (frac) o
   * «uno de cada cuatro» (de_cada, con `de` = 4). El valor queda en %.
   */
  forma?: "pct" | "frac" | "de_cada";
  /** Denominador de «k de cada N». */
  de?: number;
  /** Texto tal cual para fracciones («tres cuartos», «uno de cada diez»). */
  dicho?: string;
  /** Heredó la unidad del dato anterior («el A un 3 %, el B un cinco»). */
  eliptico?: boolean;
};

export type ItemAnio = ItemBase & { tipo: "anio"; anio: number; etiqueta: string };

export type Item = ItemLugar | ItemMagnitud | ItemAnio;

export type Paso = {
  id: string;
  pos: number;
  texto: string;
  /** Cifras dichas en el paso («120 grados», «20 segundos»). */
  magnitudes: ItemMagnitud[];
};

/** Lo mínimo de cualquier escena (núcleo o registrada). */
export type EscenaBase = {
  /** Clave de la pieza que la dibuja (ver registrarPieza). */
  tipo: string;
  /** Estable mientras la idea sigue viva. */
  id: string;
  /** Token de lo último dicho en la escena: el foco es la de mayor fin. */
  fin: number;
};

export type EscenaGlobo = EscenaBase & { tipo: "globo"; lugares: ItemLugar[] };
export type EscenaCifra = EscenaBase & { tipo: "cifra"; magnitud: ItemMagnitud };
export type EscenaComparacion = EscenaBase & { tipo: "comparacion"; magnitudes: ItemMagnitud[] };
export type EscenaLinea = EscenaBase & { tipo: "linea"; anios: ItemAnio[] };
export type EscenaPasos = EscenaBase & { tipo: "pasos"; pasos: Paso[] };
export type EscenaNucleo = EscenaGlobo | EscenaCifra | EscenaComparacion | EscenaLinea | EscenaPasos;

export type Extraccion = {
  tokens: Tok[];
  items: Item[];
  escenas: EscenaBase[];
  /** La escena de lo último dicho (o null si todavía no hay nada visual). */
  foco: EscenaBase | null;
};

/** Lo que recibe un detector registrado. Puede agregar, quitar o reemplazar escenas. */
export type ContextoDeteccion = {
  tokens: Tok[];
  items: Item[];
  /** Escenas del núcleo (mutable: el detector decide el arbitraje). */
  escenas: EscenaBase[];
  prefijo: string;
  /** Carácter donde empieza el parcial (Infinity si todo es final). */
  desdeParcial?: number;
};
export type Detector = (ctx: ContextoDeteccion) => void;

const DETECTORES: Detector[] = [];
/** Suma un detector de escenas (p. ej. Variación «de X a Y»). Devuelve cómo quitarlo. */
export function registrarDetector(d: Detector): () => void {
  DETECTORES.push(d);
  return () => {
    const i = DETECTORES.indexOf(d);
    if (i >= 0) DETECTORES.splice(i, 1);
  };
}

// ---------------------------------------------------------------- tokens

export type Tok = {
  raw: string;
  /** Normalizado: minúsculas, sin tildes ni puntos. */
  n: string;
  t: "w" | "num" | "sym" | "p";
  /** Índice de carácter en el texto. */
  ini: number;
};

const L = "A-Za-z\\u00C0-\\u024F";
// «3D», «2D», «4K», «5G»: son nombres, no cantidades (una charla de impresoras 3D no es «3 de algo»).
// Van antes que los números. Solo D (cualquier caso) y K/G mayúsculas: «5g» sigue siendo 5 gramos.
const RE_TOK = new RegExp(
  `(US\\$|U\\$S|\\$|€|%|°|º)|(\\d+(?:[Dd]|K|G)(?![${L}\\d]))|(\\d+(?:[.,]\\d+)*)|([${L}]+(?:\\.[${L}]+)+\\.?)|([${L}]+)|([.,;:!?¿¡…\\n—])`,
  "g",
);

export function tokenizar(texto: string): Tok[] {
  const out: Tok[] = [];
  for (const m of texto.matchAll(RE_TOK)) {
    const ini = m.index ?? 0;
    if (m[1]) out.push({ raw: m[1], n: m[1].toLowerCase(), t: "sym", ini });
    else if (m[2]) out.push({ raw: m[2], n: m[2].toLowerCase(), t: "w", ini });
    else if (m[3]) out.push({ raw: m[3], n: m[3], t: "num", ini });
    else if (m[4] || m[5]) {
      const raw = (m[4] || m[5])!;
      out.push({ raw, n: normalizar(raw), t: "w", ini });
    } else out.push({ raw: m[6]!, n: m[6]!, t: "p", ini });
  }
  return out;
}

// ---------------------------------------------------------------- vocabulario

const STOP = new Set(
  (
    "a al ante bajo con contra de del desde durante en entre hacia hasta para por segun sin sobre tras " +
    "el la los las lo un una unos unas y e o u ni que pero mas menos muy ya se me te le les nos su sus mi mis tu " +
    "es son fue era eran ser estar esta este esto estos estas eso esa ese aca alla ahi como cuando donde " +
    "casi aproximadamente cerca tipo veces vez"
  ).split(" "),
);
const PREPS_BORDE = new Set(
  "a al de del en por con durante hasta desde para hacia entre sobre y o e que como unos unas casi aproximadamente cerca tipo".split(
    " ",
  ),
);
const CORTES = new Set(
  "y e pero entonces despues luego primero segundo tercero finalmente ademas tambien porque perdon digo bah".split(" "),
);
/** Identificadores: el número que sigue no es una cantidad («ruta 9», «iPhone 15»). */
const IDENT = new Set(
  (
    "articulo art ruta colectivo linea iphone windows version capitulo sala numero nro puerta calle avenida av " +
    "temporada episodio android playstation ps galaxy pagina tomo ley decreto inciso dni telefono aula modelo " +
    "nivel fase gate"
  ).split(" "),
);
const APROX_ANTES = ["mas o menos", "alrededor de", "cerca de", "un toque mas de", "aproximadamente", "casi", "unos", "unas", "tipo"];
const NEGACION = ["no son", "no es", "no eran", "no fueron", "no fue", "si fuera", "si fueran", "si fuesen", "imaginate", "imaginense", "imaginemos", "supongamos", "suponete", "y si"];
const CORRECCION = ["mejor dicho", "en realidad", "me equivoque", "ah no", "no no", "perdon", "digo", "bah", "corrijo"];

type Unidad = { unidad: string; familia: string; antes?: boolean };
/** Longitud, masa, volumen, tiempo y datos solo se comparan con la misma unidad (8 h ≠ 7 días). */
const POR_UNIDAD = new Set(["longitud", "masa", "volumen", "tiempo", "datos"]);
const U = (unidad: string, familia: string, antes = false): Unidad => ({
  unidad,
  familia: POR_UNIDAD.has(familia) ? `${familia}:${unidad}` : familia,
  antes,
});
const PESOS = U("$", "dinero:$", true);
const DOLARES = U("US$", "dinero:US$", true);
const UNIDADES: Record<string, Unidad> = {
  grados: U("°", "temperatura"), grado: U("°", "temperatura"), celsius: U("°", "temperatura"),
  centigrados: U("°", "temperatura"),
  porciento: U("%", "porcentaje"),
  mm: U("mm", "longitud"), milimetros: U("mm", "longitud"), milimetro: U("mm", "longitud"),
  cm: U("cm", "longitud"), centimetros: U("cm", "longitud"), centimetro: U("cm", "longitud"),
  metros: U("m", "longitud"), metro: U("m", "longitud"),
  km: U("km", "longitud"), kilometros: U("km", "longitud"), kilometro: U("km", "longitud"),
  cuadras: U("cuadras", "longitud"), micrones: U("µm", "longitud"),
  kg: U("kg", "masa"), kilos: U("kg", "masa"), kilo: U("kg", "masa"), kilogramos: U("kg", "masa"),
  gramos: U("g", "masa"), gr: U("g", "masa"), toneladas: U("t", "masa"), tn: U("t", "masa"),
  litros: U("L", "volumen"), litro: U("L", "volumen"), ml: U("ml", "volumen"), mililitros: U("ml", "volumen"),
  segundos: U("s", "tiempo"), segundo: U("s", "tiempo"), seg: U("s", "tiempo"),
  milisegundos: U("ms", "tiempo"), ms: U("ms", "tiempo"),
  minutos: U("min", "tiempo"), minuto: U("min", "tiempo"), min: U("min", "tiempo"),
  horas: U("h", "tiempo"), hora: U("h", "tiempo"),
  dias: U("días", "tiempo"), dia: U("días", "tiempo"), semanas: U("semanas", "tiempo"),
  meses: U("meses", "tiempo"), mes: U("meses", "tiempo"), anos: U("años", "tiempo"), ano: U("años", "tiempo"),
  pesos: PESOS, peso: PESOS, mangos: PESOS, mango: PESOS,
  dolares: DOLARES, dolar: DOLARES, usd: DOLARES, verdes: DOLARES,
  euros: U("€", "dinero:€", true), euro: U("€", "dinero:€", true),
  reales: U("R$", "dinero:R$", true),
  gb: U("GB", "datos"), gigas: U("GB", "datos"), mb: U("MB", "datos"), megas: U("MB", "datos"), tb: U("TB", "datos"),
  kwh: U("kWh", "energia"), mw: U("MW", "potencia"), hectareas: U("ha", "superficie"),
  calorias: U("kcal", "energia"), kcal: U("kcal", "energia"), bpm: U("bpm", "tempo"), pisos: U("pisos", "pisos"),
  pulsaciones: U("ppm", "pulso"), latidos: U("ppm", "pulso"),
  mg: U("mg", "masa"), miligramos: U("mg", "masa"), miligramo: U("mg", "masa"),
  quintales: U("q", "masa"), quintal: U("q", "masa"),
  taza: U("taza", "volumen:taza"), tazas: U("tazas", "volumen:taza"),
  cucharada: U("cda.", "volumen:cda"), cucharadas: U("cdas.", "volumen:cda"),
  cucharadita: U("cdta.", "volumen:cdta"), cucharaditas: U("cdtas.", "volumen:cdta"),
  pizca: U("pizca", "volumen:pizca"),
  megavatios: U("MW", "potencia"), megawatts: U("MW", "potencia"), gigavatios: U("GW", "potencia"),
  ppm: U("ppm", "concentracion"), siglos: U("siglos", "tiempo"),
};
/** Unidades de dos o tres palabras («metros cuadrados», «años luz»). */
const UNIDADES_COMPUESTAS: Record<string, Unidad> = {
  "metros cuadrados": U("m²", "superficie"), "metro cuadrado": U("m²", "superficie"),
  "kilometros cuadrados": U("km²", "superficie"),
  "anos luz": U("años luz", "distancia:luz"), "ano luz": U("años luz", "distancia:luz"),
  "dias habiles": U("días hábiles", "tiempo"),
  "kilometros por hora": U("km/h", "velocidad:hora"),
};
/** «un segundo», «un minuto», «un año»: casi siempre discurso, no dato. */
const UN_DISCURSO = new Set(["peso", "mango", "dolar", "centavo", "segundo", "seg", "minuto", "min", "ano", "dia", "mes", "rato", "hora", "semana"]);
const MONEDA_ANTES: Record<string, Unidad> = { $: PESOS, "us$": DOLARES, u$s: DOLARES, usd: DOLARES, "€": U("€", "dinero:€", true) };
const ESCALAS: Record<string, number> = {
  mil: 1e3, k: 1e3, luca: 1e3, lucas: 1e3,
  millon: 1e6, millones: 1e6, palo: 1e6, palos: 1e6,
  billon: 1e12, billones: 1e12,
  gamba: 100, gambas: 100,
};
const JERGA_DINERO = new Set(["luca", "lucas", "palo", "palos", "gamba", "gambas"]);

const NUM_PALABRA: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};

// ---------------------------------------------------------------- números

function leerCifra(raw: string): { valor: number; decimales: number } {
  const tienePunto = raw.includes(".");
  const tieneComa = raw.includes(",");
  let s = raw;
  if (tienePunto && tieneComa) s = raw.replace(/\./g, "").replace(",", ".");
  else if (tienePunto) {
    const partes = raw.split(".");
    s = partes.slice(1).every((p) => p.length === 3) ? partes.join("") : raw;
  } else if (tieneComa) {
    const partes = raw.split(",");
    s = partes.length > 2 ? partes.join("") : raw.replace(",", ".");
  }
  const valor = Number(s);
  const dec = s.includes(".") ? s.split(".")[1].length : 0;
  return { valor, decimales: Math.min(dec, 2) };
}

/** Valor posicional más chico «ocupado»: 160 → 10, 100 → 100, 165 → 1. */
function lugarLibre(actual: number): number {
  if (actual === 0) return Infinity;
  if (actual % 10) return 1;
  if (actual % 100) return 10;
  return 100;
}

/**
 * Cardinales dichos con palabras: «ciento sesenta», «treinta y cinco», «mil
 * quinientos», «dos mil veintidós», «noventa y nueve coma nueve», «uno coma
 * seis uno ocho». No suma unidades sueltas seguidas («seis uno» = 6, no 7).
 */
function leerPalabras(
  toks: Tok[],
  i: number,
): { valor: number; fin: number; solo1: boolean; decimales: number } | null {
  let total = 0;
  let actual = 0;
  let j = i;
  let leidas = 0;
  let solo1 = true;
  while (j < toks.length && toks[j].t === "w") {
    const w = toks[j].n;
    if (w in NUM_PALABRA) {
      const v = NUM_PALABRA[w];
      // «ciento sesenta» sí; «seis uno» no (es otro número).
      if (leidas && !(v < lugarLibre(actual)) && !(actual === 0 && total > 0)) break;
      if (leidas && actual === 0 && total > 0 && v >= 1000) break;
      actual += v;
      if (v !== 1) solo1 = false;
    } else if (w === "mil" && toks[j + 1]?.n !== "millones" && toks[j + 1]?.n !== "millon") {
      if (total) break;
      total += (actual || 1) * 1000;
      actual = 0;
      solo1 = false;
    } else if (
      w === "y" &&
      leidas > 0 &&
      (toks[j + 1]?.n ?? "") in NUM_PALABRA &&
      NUM_PALABRA[toks[j + 1].n] < 10 &&
      actual % 10 === 0 &&
      actual % 100 !== 0
    ) {
      // «treinta y cinco» (solo después de una decena)
    } else break;
    leidas++;
    j++;
  }
  if (!leidas) return null;
  let decimales = 0;
  let valor = total + actual;
  // «dos coma cinco», «nueve coma cincuenta y ocho», «uno coma seis uno ocho».
  if ((toks[j]?.n === "coma" || toks[j]?.n === "punto") && (toks[j + 1]?.n ?? "") in NUM_PALABRA) {
    let digitos = "";
    let k = j + 1;
    const primero = NUM_PALABRA[toks[k].n];
    if (primero >= 10) {
      const p = leerPalabras(toks, k);
      if (p && p.valor < 100) {
        digitos = String(p.valor);
        k = p.fin;
      }
    } else {
      while (k < toks.length && toks[k].t === "w" && toks[k].n in NUM_PALABRA && NUM_PALABRA[toks[k].n] < 10 && digitos.length < 4) {
        digitos += String(NUM_PALABRA[toks[k].n]);
        k++;
      }
    }
    if (digitos) {
      valor = Number(`${valor}.${digitos}`);
      decimales = Math.min(digitos.length, 3);
      j = k;
      solo1 = false;
    }
  }
  return { valor, fin: j, solo1, decimales };
}

export type NumeroLeido = {
  /** Valor sin la escala. */
  valor: number;
  decimales: number;
  /** Primer token después del número (y su escala). */
  fin: number;
  escala: string | null;
  factor: number;
  esPalabra: boolean;
  /** «lucas», «palos», «gambas»: implica plata. */
  jerga: boolean;
};

/**
 * Lee un número hablado o escrito en `i`, con su escala: «2,5 millones»,
 * «medio millón», «tres palos y medio», «veinte mil», «una docena».
 * No acepta «un»/«una» sueltos (son artículos). Para detectores.
 */
export function leerNumero(toks: Tok[], i: number, permitirUn = false): NumeroLeido | null {
  const t = toks[i];
  if (!t) return null;
  let valor: number;
  let decimales = 0;
  let j: number;
  let esPalabra = false;
  let solo1 = false;
  if (t.t === "num") {
    const c = leerCifra(t.raw);
    valor = c.valor;
    decimales = c.decimales;
    j = i + 1;
    // «2 coma 5» (Scribe a veces lo escribe así)
    if (toks[j]?.n === "coma" && toks[j + 1]?.t === "num" && !t.raw.includes(",") && !t.raw.includes(".")) {
      const d = toks[j + 1].raw.replace(/\D/g, "");
      valor = Number(`${t.raw}.${d}`);
      decimales = Math.min(d.length, 3);
      j += 2;
    }
  } else if (t.t === "w" && (t.n === "medio" || t.n === "media") && (toks[i + 1]?.n ?? "") in ESCALAS) {
    // «medio millón» → 500 mil (se lee mejor que «0,5 millón»)
    const f = ESCALAS[toks[i + 1].n];
    if (f >= 1e6) return { valor: 500, decimales: 0, fin: i + 2, escala: f === 1e6 ? "mil" : "mil millones", factor: f / 1e3, esPalabra: true, jerga: JERGA_DINERO.has(toks[i + 1].n) };
    valor = 0.5;
    decimales = 1;
    j = i + 1;
    esPalabra = true;
  } else if (t.t === "w" && t.n === "mil" && (toks[i + 1]?.n === "millones" || toks[i + 1]?.n === "millon")) {
    // «mil millones» a secas = 1e9
    return { valor: 1, decimales: 0, fin: i + 2, escala: "mil millones", factor: 1e9, esPalabra: true, jerga: false };
  } else if (t.t === "w" && (t.n === "docena" || (t.n === "media" && toks[i + 1]?.n === "docena"))) {
    valor = t.n === "media" ? 6 : 12;
    j = t.n === "media" ? i + 2 : i + 1;
    esPalabra = true;
  } else if (t.t === "w" && (t.n in NUM_PALABRA || t.n === "mil")) {
    const p = leerPalabras(toks, i);
    if (!p) return null;
    valor = p.valor;
    decimales = p.decimales;
    j = p.fin;
    esPalabra = true;
    solo1 = p.solo1;
    // «una docena»
    if (solo1 && toks[j]?.n === "docena") {
      valor = 12;
      j++;
      solo1 = false;
    }
  } else return null;
  if (!Number.isFinite(valor)) return null;

  let escala: string | null = null;
  let factor = 1;
  let jerga = false;
  if (toks[j]?.t === "w" && toks[j].n in ESCALAS) {
    escala = toks[j].raw.toLowerCase();
    factor = ESCALAS[toks[j].n];
    jerga = JERGA_DINERO.has(toks[j].n);
    j++;
    if ((escala === "mil" || escala === "k") && (toks[j]?.n === "millones" || toks[j]?.n === "millon")) {
      escala = "mil millones";
      factor = 1e9;
      j++;
    }
    if (toks[j]?.n === "y" && (toks[j + 1]?.n === "medio" || toks[j + 1]?.n === "media")) {
      valor += 0.5;
      decimales = Math.max(decimales, 1);
      j += 2;
    }
    if (jerga) escala = factor === 1e3 ? "mil" : factor === 1e6 ? "millones" : null;
    if (escala === "millon") escala = "millón";
    if (factor === 100) {
      // «dos gambas» = 200: no es una escala para mostrar.
      valor *= 100;
      factor = 1;
      escala = null;
    }
  } else if (solo1 && !permitirUn) return null;
  return { valor, decimales, fin: j, escala, factor, esPalabra, jerga };
}

export function frase(toks: Tok[], i: number, lista: string[]): number {
  for (const m of lista) {
    const ps = m.split(" ");
    let ok = true;
    for (let k = 0; k < ps.length; k++) {
      if (toks[i + k]?.t !== "w" || toks[i + k].n !== ps[k]) {
        ok = false;
        break;
      }
    }
    if (ok) return ps.length;
  }
  return 0;
}

/** ¿Hay alguna de las frases en las `n` palabras previas a `i` (sin cruzar `limite` ni un punto)? */
function haciaAtras(toks: Tok[], i: number, limite: number, n: number, lista: string[]): boolean {
  for (let k = i - 1; k >= Math.max(limite, i - n); k--) {
    if (toks[k].t === "p" && /[.!?\n]/.test(toks[k].raw)) return false;
    if (frase(toks, k, lista)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- etiquetas

const BORDE_ART = new Set(["el", "la", "los", "las", "lo", "un", "una"]);
export function recortar(palabras: string[]): string[] {
  let a = 0;
  let b = palabras.length;
  const borde = (w: string) => PREPS_BORDE.has(normalizar(w)) || BORDE_ART.has(normalizar(w));
  while (a < b && borde(palabras[a])) a++;
  while (b > a && borde(palabras[b - 1])) b--;
  return palabras.slice(a, b);
}

export function contextoAntes(toks: Tok[], desde: number, limite: number, max = 4): string {
  const palabras: string[] = [];
  for (let k = desde - 1; k >= limite && palabras.length < max; k--) {
    const t = toks[k];
    if (t.t !== "w" || CORTES.has(t.n)) break;
    palabras.unshift(t.raw);
  }
  const limpio = recortar(palabras);
  return limpio.join(" ").toLowerCase();
}

export function contextoDespues(toks: Tok[], desde: number, max = 4): string {
  const palabras: string[] = [];
  for (let k = desde; k < toks.length && palabras.length < max; k++) {
    const t = toks[k];
    if (t.t !== "w" || CORTES.has(t.n)) break;
    palabras.push(t.raw);
  }
  return recortar(palabras).join(" ").toLowerCase();
}

/** Si el contexto previo es solo relleno («el»), usa lo que sigue («de los usuarios»). */
function etiquetaDe(antes: string, despues: string): string {
  const util = antes.split(" ").some((w) => w && !STOP.has(normalizar(w)));
  return util ? antes : despues || antes;
}

// ---------------------------------------------------------------- listas

type Marca = { pos: number; fin: number; inicio: boolean };
const MARCAS_INICIO = ["en primer lugar", "lo primero", "para empezar", "primer paso", "primero", "primera"];
const MARCAS_SIGUE = [
  "en segundo lugar", "en tercer lugar", "y por ultimo", "por ultimo", "a continuacion", "mas tarde",
  "y despues", "y luego", "despues", "luego", "segundo", "tercero", "cuarto", "quinto", "finalmente", "al final",
];


// ---------------------------------------------------------------- normalizador: piezas sueltas

const ANIO_ACTUAL = 2026;
const ADVERBIOS = new Set("todavia ya siempre nunca tambien solo recien aun hoy ahora apenas casi".split(" "));
const ARTICULOS = new Set(["el", "la", "los", "las", "un", "una", "lo", "unos", "unas"]);
const DEFINIDOS = new Set(["los", "las", "mis", "sus", "tus", "estos", "estas", "esos", "esas", "nuestros", "nuestras", "aquellos", "aquellas"]);
/** Plurales de discurso: «tres cosas», «dos temas» no son cantidades para dibujar. */
const NO_CONTABLES = new Set(
  (
    "cosas veces temas puntos ideas preguntas ejemplos maneras formas partes opciones razones motivos cuestiones " +
    "palabras etapas pasos fases pilares claves consejos errores tipos niveles aspectos casos cositas mitades " +
    "gracias minutos segundos horas dias anos meses semanas lados caminos alternativas preguntas momentos"
  ).split(" "),
);

/** ¿«tres huevos», «ciento veinte camiones»? Palabra-número + sustantivo contable plural. */
function cosaContable(toks: Tok[], i: number, j: number, valor: number): boolean {
  const a = toks[j];
  if (!a || a.t !== "w" || valor < 2) return false;
  if (!a.n.endsWith("s") || a.n.length < 4 || NO_CONTABLES.has(a.n) || STOP.has(a.n)) return false;
  // «los tres hermanos», «mis dos hijos»: definido = no es un dato.
  if (toks[i - 1] && DEFINIDOS.has(toks[i - 1].n)) return false;
  // Verbos en primera persona plural («cinco hacemos») o adverbios.
  if (/(amos|emos|imos|mente)$/.test(a.n)) return false;
  return true;
}

const PERIODOS: [string, string][] = [
  ["por mes", "mes"], ["al mes", "mes"], ["mes a mes", "mes"], ["mensual", "mes"], ["mensuales", "mes"], ["por cada mes", "mes"],
  ["por ano", "año"], ["al ano", "año"], ["anual", "año"], ["anuales", "año"], ["ano a ano", "año"],
  ["por hora", "hora"], ["la hora", "hora"], ["por segundo", "segundo"], ["por dia", "día"], ["al dia", "día"],
  ["diarios", "día"], ["por semana", "semana"], ["a la semana", "semana"], ["por persona", "persona"], ["por cabeza", "persona"],
];
function leerPeriodo(toks: Tok[], j: number): { periodo: string; fin: number } | null {
  for (const [f, per] of PERIODOS) {
    const n = frase(toks, j, [f]);
    if (n) return { periodo: per, fin: j + n };
  }
  return null;
}

/** «en el ochenta y seis», «del treinta y nueve al cuarenta y cinco»: año de dos cifras. */
function anioCorto(toks: Tok[], i: number, j: number, valor: number): boolean {
  if (!Number.isInteger(valor) || valor < 10 || valor > 99) return false;
  const p1 = toks[i - 1]?.n;
  const p2 = toks[i - 2]?.n;
  const sig = toks[j];
  // No es año si sigue algo que lo hace cantidad («en el treinta por ciento»).
  if (sig && sig.t === "w" && (sig.n in UNIDADES || sig.n in ESCALAS || sig.n === "por" || sig.n === "de")) return false;
  if (sig && sig.t === "sym") return false;
  if (p1 === "el" && (p2 === "en" || p2 === "desde" || p2 === "hasta" || p2 === "para")) return true;
  if (p1 === "del" && sig?.n === "al") {
    // «del treinta y nueve al cuarenta y cinco» sí; «del treinta al diez por ciento» no.
    const n2 = leerNumero(toks, j + 1, true);
    if (!n2 || n2.escala) return false;
    const s2 = toks[n2.fin];
    if (s2 && (s2.t === "sym" || s2.n in UNIDADES || s2.n === "por")) return false;
    return valor >= 20 && (n2.valor > valor || n2.valor >= 1000 || n2.valor < 20);
  }
  if (p1 === "al") {
    const kDel = toks.slice(Math.max(0, i - 8), i).findIndex((t) => t.n === "del");
    if (kDel < 0) return false;
    const n1 = leerNumero(toks, Math.max(0, i - 8) + kDel + 1, true);
    return !!n1 && n1.valor >= 20 && n1.valor < 100 && (valor > n1.valor || valor < 20);
  }
  return false;
}

/** «cien por ciento seguro», «en dos minutos termino», «mil veces te lo dije». */
function esDiscurso(toks: Tok[], i: number, j: number, valor: number, unidad: Unidad): boolean {
  const sig = toks[j]?.n ?? "";
  if (unidad.familia === "porcentaje" && valor === 100) {
    if (/^(segur|convencid|de$|real|comprometid|honest|cierto|mio)/.test(sig) || toks[i - 1]?.n === "un" || toks[i - 1]?.n === "al") {
      return sig !== "de" || toks[j + 1]?.n === "acuerdo";
    }
  }
  if (unidad.familia.startsWith("tiempo") && toks[i - 1]?.n === "en" && valor <= 15 && (unidad.unidad === "min" || unidad.unidad === "s")) {
    if (/(o|amos|emos|imos)$/.test(sig) || ["les", "te", "lo", "la", "me", "nos", "ya"].includes(sig) || !sig) return true;
  }
  return false;
}

/** Moneda dicha antes en la misma charla («veinte mil millones de dólares… quinientos palos» → US$). */
function monedaDeContexto(items: Item[], i: number): Unidad | null {
  for (let k = items.length - 1; k >= 0; k--) {
    const it = items[k];
    if (i - it.pos > 30) break;
    if (it.tipo === "magnitud" && it.familia.startsWith("dinero:")) {
      return { unidad: it.unidad, familia: it.familia, antes: it.unidadAntes };
    }
  }
  return null;
}

/**
 * Elipsis: un número suelto después de un dato con unidad, en la misma oración,
 * hereda su unidad: «el A un 3 %, el B un cinco», «seis horas, y deberíamos
 * dormir ocho». Conservador: el número cierra la cláusula y el dato anterior
 * está a ≤ 10 tokens sin escala (no inventa «millones»).
 */
function herenciaEliptica(
  toks: Tok[],
  items: Item[],
  i: number,
  j: number,
  valor: number,
): { unidad: Unidad; palabra?: string } | null {
  const ref = [...items].reverse().find((x): x is ItemMagnitud => x.tipo === "magnitud");
  if (!ref || ref.factor !== 1 || i - ref.pos > 10 || i - ref.pos < 2) return null;
  for (let k = ref.pos + 1; k < i; k++) if (toks[k].t === "p" && /[.!?\n]/.test(toks[k].raw)) return null;
  let sig = toks[j];
  // Cierre explícito (puntuación o nexo): al final del parcial todavía puede venir la unidad.
  const cierraEn = (t: Tok | undefined) => !!t && ((t.t === "p" && t.raw !== "—") || ["y", "pero", "mientras", "en", "contra"].includes(t.n));
  // Composición: «ochenta por ciento algodón y veinte poliéster».
  let palabra: string | undefined;
  if (ref.familia === "porcentaje" && sig?.t === "w" && !STOP.has(sig.n) && sig.n.length >= 3 && cierraEn(toks[j + 1])) {
    palabra = sig.raw.toLowerCase();
    sig = toks[j + 1];
  }
  if (!cierraEn(sig)) return null;
  // Tiene que haber un nexo de contraste antes del número.
  let nexo = false;
  for (let k = i - 1; k >= Math.max(ref.pos + 1, i - 5); k--) {
    if (toks[k].raw === "," || ["y", "pero", "mientras", "era", "es", "son", "ahora", "contra", "versus", "vs"].includes(toks[k].n)) nexo = true;
  }
  if (!nexo) return null;
  // Mismo orden de magnitud aproximado (evita «a las nueve»).
  const r = ref.valor;
  if (valor <= 0 || valor > r * 50 || valor < r / 50) return null;
  if (toks[i - 1]?.n === "las" || toks[i - 1]?.n === "los") return null;
  return { unidad: { unidad: ref.unidad, familia: ref.familia, antes: ref.unidadAntes }, palabra };
}

/** «El A tuvo un 3 %»: nombre propio o letra cerca, mejor etiqueta que «tuvo». */
function nombrePropioAntes(toks: Tok[], desde: number, limite: number): string {
  for (let k = desde - 1; k >= Math.max(limite, desde - 5); k--) {
    const t = toks[k];
    if (t.t === "p" && /[.!?\n]/.test(t.raw)) break;
    if (t.t !== "w") continue;
    const ant = toks[k - 1];
    const inicio = !ant || (ant.t === "p" && /[.!?\n¿¡]/.test(ant.raw));
    if (!inicio && t.raw[0] !== t.raw[0].toLowerCase() && !BORDE_ART.has(t.n)) return t.raw;
  }
  return "";
}

const OBJETO_DISCURSO = new Set("camino charla partido recorrido viaje carrera pelicula libro cancion discurso".split(" "));
const FRACCIONES: Record<string, number> = {
  mitad: 50, tercio: 100 / 3, tercios: 100 / 3, cuarto: 25, cuartos: 25, quinto: 20, quintos: 20, decimo: 10, decimos: 10,
};
/**
 * «uno de cada cuatro», «nueve de cada diez», «la mitad de los…», «tres
 * cuartos de…», «un cuarto en bonos». Devuelve el valor en %.
 */
function leerFraccion(
  toks: Tok[],
  i: number,
): { pct: number; fin: number; forma: "frac" | "de_cada"; de?: number; dicho: string; aprox: boolean } | null {
  const t = toks[i];
  if (!t || (t.t !== "w" && t.t !== "num")) return null;
  // k de cada N
  const k = leerNumero(toks, i, true);
  if (k && !k.escala && toks[k.fin]?.n === "de" && toks[k.fin + 1]?.n === "cada") {
    const n = leerNumero(toks, k.fin + 2, true);
    if (n && !n.escala && n.valor > k.valor && n.valor <= 1000 && k.valor >= 1) {
      let fin = n.fin;
      if (toks[fin]?.n === "veces") fin++;
      const dicho = toks.slice(i, n.fin).map((x) => x.raw).join(" ").toLowerCase();
      return { pct: (k.valor / n.valor) * 100, fin, forma: "de_cada", de: n.valor, dicho, aprox: false };
    }
  }
  // la mitad / un tercio / tres cuartos
  if (t.t !== "w") return null;
  let num = 1;
  let j = i;
  if (t.n === "la" || t.n === "un" || t.n === "una") j = i + 1;
  else {
    const w = leerNumero(toks, i, true);
    if (!w || w.escala || w.valor > 9 || !Number.isInteger(w.valor)) return null;
    num = w.valor;
    j = w.fin;
  }
  const f = toks[j];
  if (!f || !(f.n in FRACCIONES)) return null;
  if ((t.n === "la") !== (f.n === "mitad")) return null;
  if (num > 1 && !f.n.endsWith("s")) return null;
  if (num === 1 && f.n.endsWith("s")) return null;
  // «en la mitad del camino», «a la mitad», «un cuarto de hora», «y cuarto», «la mitad que» (factor).
  const p = toks[i - 1]?.n;
  if (p === "en" || p === "a" || p === "por" || p === "y" || p === "hasta") return null;
  const sig = toks[j + 1];
  if (sig?.n === "que" || sig?.n === "hace") return null;
  if (sig?.n === "de" && (toks[j + 2]?.n in UNIDADES || toks[j + 2]?.n === "hora" || toks[j + 2]?.n === "kilo")) return null;
  // Con objeto («de los chicos») o en reparto («un cuarto en bonos»).
  const conObjeto =
    (sig?.n === "de" || sig?.n === "del") && !OBJETO_DISCURSO.has(toks[j + 2]?.n === "la" || toks[j + 2]?.n === "el" ? toks[j + 3]?.n ?? "" : toks[j + 2]?.n ?? "");
  const reparto = sig?.n === "en" || sig?.n === "para";
  if (!conObjeto && !reparto) return null;
  const pct = num * FRACCIONES[f.n];
  return { pct, fin: j + 1, forma: "frac", dicho: toks.slice(i, j + 1).map((x) => x.raw).join(" ").toLowerCase(), aprox: false };
}

/** «de los clientes vuelve» → «clientes que vuelven»; «del tráfico viene del celular» → «tráfico que viene del celular». */
function sujetoDespues(toks: Tok[], j: number): string | null {
  let k = j;
  if (toks[k]?.n !== "de" && toks[k]?.n !== "del") return null;
  k++;
  if (toks[k] && ARTICULOS.has(toks[k].n)) k++;
  const n0 = toks[k];
  if (!n0 || n0.t !== "w" || STOP.has(n0.n) || CORTES.has(n0.n)) return null;
  const nucleo = [n0.raw.toLowerCase()];
  k++;
  const plural = n0.n.endsWith("s");
  const n1 = toks[k];
  // Adjetivo que concuerda: «clientes activos», «población activa».
  if (n1?.t === "w" && !STOP.has(n1.n) && !CORTES.has(n1.n)) {
    const concuerda = plural ? n1.n.endsWith("s") : (n0.n.endsWith("a") && n1.n.endsWith("a")) || (n0.n.endsWith("o") && n1.n.endsWith("o"));
    if (concuerda && !/(an|en)$/.test(n1.n)) {
      nucleo.push(n1.raw.toLowerCase());
      k++;
    }
  }
  const v = toks[k];
  if (!v || v.t !== "w" || STOP.has(v.n) || CORTES.has(v.n) || ADVERBIOS.has(v.n)) return nucleo.join(" ");
  let verbo = v.raw.toLowerCase();
  if (plural && /[ae]$/.test(v.n)) verbo += "n";
  const cola: string[] = [];
  if ((toks[k + 1]?.n === "de" || toks[k + 1]?.n === "del" || toks[k + 1]?.n === "en") && toks[k + 2]?.t === "w") {
    cola.push(toks[k + 1].raw.toLowerCase(), toks[k + 2].raw.toLowerCase());
  }
  return [...nucleo, "que", verbo, ...cola].join(" ");
}

/** Objeto de una proporción: «de los adultos» → «adultos»; «adultos tiene diabetes» → «adultos». */
function etiquetaObjeto(toks: Tok[], j: number): string {
  const suj = sujetoDespues(toks, j);
  if (suj) return suj;
  let k = j;
  if (toks[k]?.n === "en" || toks[k]?.n === "para") {
    // reparto: «un cuarto en bonos»
    k++;
    if (toks[k] && ARTICULOS.has(toks[k].n)) k++;
    return toks[k]?.t === "w" && !STOP.has(toks[k].n) ? toks[k].raw.toLowerCase() : "";
  }
  const w = toks[k];
  if (w?.t === "w" && !STOP.has(w.n) && !CORTES.has(w.n)) {
    const v = toks[k + 1];
    if (v?.t === "w" && !STOP.has(v.n) && !CORTES.has(v.n)) {
      const plural = w.n.endsWith("s") && /[ae]$/.test(v.n);
      const obj = toks[k + 2];
      const cola = obj?.t === "w" && !STOP.has(obj.n) && !CORTES.has(obj.n) ? ` ${obj.raw.toLowerCase()}` : "";
      return `${w.raw.toLowerCase()} que ${v.raw.toLowerCase()}${plural ? "n" : ""}${cola}`;
    }
    return w.raw.toLowerCase();
  }
  return "";
}

// ---------------------------------------------------------------- extracción

export type OpcionesExtraer = {
  /** Se antepone a los ids (ventanas de texto en charlas largas). */
  prefijo?: string;
  /** Carácter donde empieza el parcial: lo que viene después es provisional. */
  desdeParcial?: number;
};

export function extraer(texto: string, opciones: OpcionesExtraer = {}): Extraccion {
  const prefijo = opciones.prefijo ?? "";
  const desdeParcial = opciones.desdeParcial ?? Infinity;
  const toks = tokenizar(texto);
  const items: Item[] = [];
  const consumido = new Uint8Array(toks.length);
  let nLugar = 0;
  let nMag = 0;
  let nAnio = 0;
  /** Fin de la última cifra o año: corta el contexto de la siguiente. */
  let ultimoItemFin = 0;
  const prov = (i: number) => toks[i].ini >= desdeParcial;

  for (let i = 0; i < toks.length; i++) {
    if (consumido[i]) continue;
    const t = toks[i];

    // --- lugares (n-gramas, el más largo gana)
    if (t.t === "w") {
      let hallado: { lugar: Lugar; largo: number } | null = null;
      for (let n = Math.min(MAX_PALABRAS_LUGAR, toks.length - i); n >= 1 && !hallado; n--) {
        let clave = "";
        let ok = true;
        for (let k = 0; k < n; k++) {
          const tk = toks[i + k];
          if (tk.t !== "w") {
            ok = false;
            break;
          }
          clave += (k ? " " : "") + tk.n;
        }
        const lugar = ok ? LUGARES.get(clave) : undefined;
        if (!lugar) continue;
        if (lugar.ambiguo) {
          const c = t.raw[0];
          if (c !== c.toUpperCase()) continue;
          // Al comienzo de una oración la mayúscula no dice nada.
          const prev = toks[i - 1];
          if (n === 1 && (!prev || (prev.t === "p" && prev.raw !== ","))) continue;
        }
        hallado = { lugar, largo: n };
      }
      // Calles («Av. Corrientes», «calle Francia») no son lugares del globo.
      if (hallado && !(toks[i - 1] && IDENT.has(toks[i - 1].n))) {
        items.push({ tipo: "lugar", id: `${prefijo}lugar-${nLugar++}`, pos: i, provisional: prov(i), lugar: hallado.lugar });
        for (let k = 0; k < hallado.largo; k++) consumido[i + k] = 1;
        i += hallado.largo - 1;
        continue;
      }
    }

    // --- números (cifras o palabras)
    // «uno de cada cuatro», «la mitad de», «tres cuartos de»: proporciones.
    const fr = leerFraccion(toks, i);
    if (fr) {
      const previoFr = toks[i - 1];
      const negado = haciaAtras(toks, i, ultimoItemFin, 4, NEGACION) && !haciaAtras(toks, i, ultimoItemFin, 4, CORRECCION);
      if (!negado && !(previoFr && IDENT.has(previoFr.n))) {
        items.push({
          tipo: "magnitud",
          id: `${prefijo}mag-${nMag++}`,
          pos: i,
          provisional: prov(i),
          valor: fr.pct,
          decimales: fr.pct % 1 ? 1 : 0,
          escala: null,
          factor: 1,
          unidad: "%",
          unidadAntes: false,
          familia: "porcentaje",
          etiqueta: etiquetaObjeto(toks, fr.fin) || contextoAntes(toks, i, ultimoItemFin),
          aprox: fr.aprox || haciaAtras(toks, i, ultimoItemFin, 3, APROX_ANTES),
          corrigeA: null,
          forma: fr.forma,
          de: fr.de,
          dicho: fr.dicho,
          hasta: fr.fin,
        });
      }
      for (let k = i; k < fr.fin; k++) consumido[k] = 1;
      ultimoItemFin = fr.fin;
      i = fr.fin - 1;
      continue;
    }

    // «un grado y medio», «una taza», «un kilo»: «un» vale si sigue una unidad (no de tiempo corto).
    const sigUn = toks[i + 1];
    const unConUnidad =
      t.t === "w" &&
      (t.n === "un" || t.n === "una") &&
      sigUn?.t === "w" &&
      sigUn.n in UNIDADES &&
      !UN_DISCURSO.has(sigUn.n);
    const unoPct = t.n === "uno" && (frase(toks, i + 1, ["por ciento"]) > 0 || toks[i + 1]?.n === "%");
    const num = leerNumero(toks, i, unConUnidad || unoPct);
    if (!num) continue;
    let valor = num.valor;
    let decimales = num.decimales;
    let j = num.fin;
    const esPalabra = num.esPalabra;
    const escala0 = num.escala;
    let esAnioPosible =
      (t.t === "num" && /^\d{4}$/.test(t.raw) && valor >= 1800 && valor <= 2100) ||
      (esPalabra && !escala0 && valor >= 1800 && valor <= 2100 && Number.isInteger(valor) && (t.n === "dos" || t.n === "mil"));
    if (escala0) esAnioPosible = false;

    // Contraejemplos: identificadores («ruta 9», «iPhone 15»).
    const previo = toks[i - 1];
    if (previo && IDENT.has(previo.n)) {
      i = j - 1;
      continue;
    }

    // Moneda antes: «$ 1.500», «US$ 300», «USD 300».
    let unidad: Unidad | null = previo ? (MONEDA_ANTES[previo.n] ?? null) : null;

    const escala: string | null = escala0;
    const factor = num.factor;
    if (num.jerga && !unidad) {
      const verdes = toks[j]?.n === "verdes" || (toks[j]?.n === "en" && toks[j + 1]?.n === "dolares");
      unidad = verdes ? DOLARES : monedaDeContexto(items, i) ?? PESOS;
      if (toks[j]?.n === "verdes") j++;
    }

    // Unidad después.
    let aproxDespues = false;
    let eliptico = false;
    let etiquetaEliptica = "";
    if (!unidad) {
      const a = toks[j];
      const b = toks[j + 1];
      const de = a?.n === "de" && b?.t === "w" ? b : null;
      if (a?.t === "sym" && a.n === "%") {
        unidad = U("%", "porcentaje");
        j++;
      } else if (a?.t === "sym" && (a.n === "°" || a.n === "º")) {
        unidad = U("°", "temperatura");
        j++;
        if (toks[j]?.t === "w" && (toks[j].n === "c" || toks[j].n === "f")) j++;
      } else if (a?.n === "por" && b?.n === "ciento") {
        unidad = U("%", "porcentaje");
        j += 2;
      } else if (a?.n === "y" && b?.n === "pico" && (toks[j + 2]?.n ?? "") in UNIDADES) {
        aproxDespues = true;
        unidad = UNIDADES[toks[j + 2].n];
        j += 3;
      } else if (a?.t === "w" && frase(toks, j, Object.keys(UNIDADES_COMPUESTAS))) {
        const largo = frase(toks, j, Object.keys(UNIDADES_COMPUESTAS));
        const clave = toks.slice(j, j + largo).map((x) => x.n).join(" ");
        unidad = UNIDADES_COMPUESTAS[clave];
        j += largo;
      } else if (a?.t === "w" && a.n in UNIDADES) {
        unidad = UNIDADES[a.n];
        j++;
      } else if (escala && de && de.n in UNIDADES) {
        unidad = UNIDADES[de.n];
        j += 2;
      } else if (
        !esAnioPosible &&
        a?.t === "w" &&
        !STOP.has(a.n) &&
        a.n.length >= 3 &&
        a.raw[0] === a.raw[0].toLowerCase() &&
        !(a.n in NUM_PALABRA) &&
        !(a.n in ESCALAS) &&
        (!esPalabra || cosaContable(toks, i, j, valor))
      ) {
        unidad = U(a.raw.toLowerCase(), `cosa:${a.n}`);
        j++;
      } else if (escala && de && !STOP.has(de.n) && de.n.length >= 3 && de.raw[0] === de.raw[0].toLowerCase()) {
        unidad = U(de.raw.toLowerCase(), `cosa:${de.n}`);
        j += 2;
      } else if (escala) {
        unidad = U("", "cantidad");
      } else {
        // Elipsis: «el A tuvo un 3 %, el B un cinco», «dormimos seis horas y deberíamos ocho».
        const her = anioCorto(toks, i, j, valor) ? null : herenciaEliptica(toks, items, i, j, valor);
        if (her) {
          unidad = her.unidad;
          eliptico = true;
          if (her.palabra) {
            etiquetaEliptica = her.palabra;
            j++;
          }
        }
      }
    }
    // «un grado y medio», «dos horas y media», «tres horas y cuarto».
    if (unidad && !escala && toks[j]?.n === "y" && (toks[j + 1]?.n === "medio" || toks[j + 1]?.n === "media")) {
      valor += 0.5;
      decimales = Math.max(decimales, 1);
      j += 2;
    } else if (unidad?.unidad === "h" && toks[j]?.n === "y" && toks[j + 1]?.n === "cuarto") {
      valor += 0.25;
      decimales = 2;
      j += 2;
    }
    // «kilómetros por hora», «piezas por hora», «diez lucas por mes».
    let periodo: string | null = null;
    if (unidad) {
      const per = leerPeriodo(toks, j);
      if (per) {
        if (unidad!.familia.startsWith("longitud") && (per.periodo === "hora" || per.periodo === "segundo")) {
          unidad = U(`${unidad!.unidad}/${per.periodo === "hora" ? "h" : "s"}`, `velocidad:${per.periodo}`);
        } else periodo = per.periodo;
        j = per.fin;
      }
    }
    if (toks[j]?.n === "y" && toks[j + 1]?.n === "pico") {
      aproxDespues = true;
      j += 2;
    }
    if (toks[j]?.n === "largos" || toks[j]?.n === "largas") {
      aproxDespues = true;
      j++;
    }

    // Lo negado o hipotético no se dibuja.
    if (haciaAtras(toks, i, ultimoItemFin, 4, NEGACION) && !haciaAtras(toks, i, ultimoItemFin, 4, CORRECCION)) {
      ultimoItemFin = j;
      i = j - 1;
      continue;
    }

    // Año de dos cifras: «en el ochenta y seis», «del treinta y nueve al cuarenta y cinco».
    if (!unidad && !escala && anioCorto(toks, i, j, valor)) {
      esAnioPosible = true;
      valor = valor <= (ANIO_ACTUAL % 100) + 5 ? 2000 + valor : 1900 + valor;
    }

    // Año: cuatro cifras (o «dos mil veinte») sin unidad ni moneda.
    if (esAnioPosible && !unidad && !escala) {
      items.push({
        tipo: "anio",
        id: `${prefijo}anio-${nAnio++}`,
        pos: i,
        provisional: prov(i),
        anio: valor,
        hasta: j,
        etiqueta:
          toks[j]?.n === "al" || toks[i - 1]?.n === "al"
            ? contextoAntes(toks, toks[i - 1]?.n === "al" ? i - 1 : i, ultimoItemFin)
            : contextoDespues(toks, j) || contextoAntes(toks, i, ultimoItemFin),
      });
      for (let k = i; k < j; k++) consumido[k] = 1;
      ultimoItemFin = j;
      i = j - 1;
      continue;
    }
    if (!unidad) {
      if (esPalabra) i = j - 1;
      continue;
    }

    // Énfasis y discurso: «cien por ciento seguro», «en dos minutos termino».
    if (esDiscurso(toks, i, j, valor, unidad)) {
      ultimoItemFin = j;
      i = j - 1;
      continue;
    }

    const inicioEtiqueta = previo && MONEDA_ANTES[previo.n] ? i - 1 : i;
    const nuevo: ItemMagnitud = {
      tipo: "magnitud",
      id: `${prefijo}mag-${nMag++}`,
      pos: i,
      provisional: prov(i),
      valor,
      decimales,
      escala,
      factor,
      unidad: unidad.unidad,
      unidadAntes: !!unidad.antes,
      familia: unidad.familia,
      etiqueta: etiquetaDe(contextoAntes(toks, inicioEtiqueta, ultimoItemFin), sujetoDespues(toks, j) ?? contextoDespues(toks, j)),
      aprox: aproxDespues || haciaAtras(toks, inicioEtiqueta, ultimoItemFin, 3, APROX_ANTES),
      corrigeA: null,
      periodo,
      hasta: j,
      ...(eliptico ? { eliptico: true } : {}),
    };
    if (nuevo.familia === "porcentaje" && !eliptico) {
      const w = toks[j];
      const tras = toks[j + 1];
      const cierra = !tras || tras.t === "p" || tras.n === "y" || tras.n === "e";
      if (w?.t === "w" && !STOP.has(w.n) && w.n.length >= 3 && cierra && w.raw[0] === w.raw[0].toLowerCase()) {
        nuevo.etiqueta = w.raw.toLowerCase();
      } else {
        const propio = nombrePropioAntes(toks, inicioEtiqueta, ultimoItemFin);
        if (propio) nuevo.etiqueta = propio;
      }
    }
    if (eliptico) {
      const ref = [...items].reverse().find((x): x is ItemMagnitud => x.tipo === "magnitud");
      const propia = contextoAntes(toks, inicioEtiqueta, ultimoItemFin);
      nuevo.etiqueta =
        etiquetaEliptica ||
        nombrePropioAntes(toks, inicioEtiqueta, ultimoItemFin) ||
        (propia && propia.split(" ").some((w) => !STOP.has(normalizar(w))) ? propia : "");
      if (ref) {
        nuevo.unidad = ref.unidad;
        nuevo.unidadAntes = ref.unidadAntes;
        nuevo.familia = ref.familia;
      }
    }

    // «se mantiene a 37 grados durante 20 segundos»: sin contexto propio, hereda el del dato anterior.
    if (!nuevo.etiqueta && !nuevo.familia.startsWith("cosa:")) {
      const ant = items[items.length - 1];
      if (ant?.tipo === "magnitud" && i - ultimoItemFin <= 3) {
        const puente: string[] = [];
        for (let k = ultimoItemFin; k < inicioEtiqueta; k++) if (toks[k].t === "w") puente.push(toks[k].raw.toLowerCase());
        nuevo.etiqueta = [ant.etiqueta, ...puente].filter(Boolean).join(" ");
      }
    }

    // Corrección: «a 120, perdón, 160 grados» → reemplaza el último valor de la misma familia.
    if (haciaAtras(toks, i, 0, 5, CORRECCION)) {
      for (let k = items.length - 1; k >= 0; k--) {
        const it = items[k];
        if (it.tipo !== "magnitud") continue;
        if (i - it.pos > 14) break;
        const comodin = nuevo.familia.startsWith("cosa:") || nuevo.familia === "cantidad";
        if (it.familia !== nuevo.familia && !comodin) break;
        nuevo.id = it.id;
        nuevo.corrigeA = it.valor * it.factor;
        nuevo.etiqueta = it.etiqueta;
        if (comodin) {
          nuevo.unidad = it.unidad;
          nuevo.unidadAntes = it.unidadAntes;
          nuevo.familia = it.familia;
        }
        nMag--;
        items.splice(k, 1);
        break;
      }
    }

    items.push(nuevo);
    for (let k = i; k < j; k++) consumido[k] = 1;
    ultimoItemFin = j;
    i = j - 1;
  }

  // --- pasos (listas ordenadas)
  const marcas: Marca[] = [];
  let abierta = false;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t !== "w") continue;
    const ini = frase(toks, i, MARCAS_INICIO);
    // «primero que nada» es discurso, no un paso; «el primero que llegue» tampoco.
    const articulo = ["el", "la", "lo"].includes(toks[i - 1]?.n ?? "");
    if (ini && !articulo && toks[i + ini]?.n !== "que") {
      marcas.push({ pos: i, fin: i + ini, inicio: true });
      abierta = true;
      i += ini - 1;
      continue;
    }
    if (!abierta) continue;
    const sig = frase(toks, i, MARCAS_SIGUE);
    if (!sig) continue;
    // «20 segundos»: «segundo» después de un número es unidad, no orden.
    if (toks[i - 1]?.t === "num" || consumido[i]) continue;
    if (i - marcas[marcas.length - 1].fin > 45) {
      abierta = false;
      continue;
    }
    marcas.push({ pos: i, fin: i + sig, inicio: false });
    i += sig - 1;
  }

  const listas: Paso[][] = [];
  let pasos: Paso[] = [];
  let nPaso = 0;
  const absorbidos = new Set<string>();
  const cerrar = () => {
    if (!pasos.length) return;
    // Si la lista habla de lugares, gana el globo.
    const desde = pasos[0].pos;
    const hasta = pasos[pasos.length - 1].pos + 12;
    const lugaresEnLista = items.filter((it) => it.tipo === "lugar" && it.pos >= desde && it.pos <= hasta).length;
    if (lugaresEnLista < 2) listas.push(pasos);
    else for (const p of pasos) for (const mg of p.magnitudes) absorbidos.delete(mg.id);
    pasos = [];
  };
  for (let m = 0; m < marcas.length; m++) {
    const marca = marcas[m];
    if (marca.inicio) cerrar();
    const sig = marcas[m + 1];
    let fin = marca.fin;
    while (fin < toks.length && (!sig || fin < sig.pos) && !(toks[fin].t === "p" && /[.!?\n]/.test(toks[fin].raw))) fin++;
    const magnitudes = items.filter(
      (it): it is ItemMagnitud => it.tipo === "magnitud" && it.pos >= marca.fin && it.pos < fin,
    );
    for (const mg of magnitudes) absorbidos.add(mg.id);
    // Texto del paso: hasta la primera cifra (las cifras van aparte), siete palabras.
    const hasta = magnitudes[0]?.pos ?? fin;
    const palabras: string[] = [];
    for (let k = marca.fin; k < hasta && palabras.length < 7; k++) {
      if (toks[k].t === "w" || toks[k].t === "num") palabras.push(toks[k].raw);
    }
    pasos.push({
      id: `${prefijo}paso-${nPaso++}`,
      pos: Math.max(marca.pos, fin - 1),
      texto: recortar(palabras).join(" "),
      magnitudes,
    });
  }
  cerrar();

  // --- escenas del núcleo («una pieza por idea, que crece»)
  const escenas: EscenaBase[] = [];
  let globo: EscenaGlobo | null = null;
  let linea: EscenaLinea | null = null;
  const porFamilia = new Map<string, EscenaCifra | EscenaComparacion>();

  for (const it of items) {
    if (absorbidos.has(it.id)) continue;
    if (it.tipo === "lugar") {
      if (globo && it.pos - globo.fin <= 60) {
        const ult = globo.lugares[globo.lugares.length - 1];
        if (ult.lugar.nombre !== it.lugar.nombre) globo.lugares.push(it);
        globo.fin = it.pos;
      } else {
        globo = { tipo: "globo", id: `globo-${it.id}`, fin: it.pos, lugares: [it] };
        escenas.push(globo);
      }
    } else if (it.tipo === "anio") {
      if (linea && it.pos - linea.fin <= 45) {
        linea.anios.push(it);
        linea.fin = it.pos;
      } else {
        linea = { tipo: "linea", id: `linea-${it.id}`, fin: it.pos, anios: [it] };
        escenas.push(linea);
      }
    } else {
      const previa = porFamilia.get(it.familia);
      if (previa && it.pos - previa.fin <= 35) {
        const idx = escenas.indexOf(previa);
        const mags = previa.tipo === "cifra" ? [previa.magnitud, it] : [...previa.magnitudes, it];
        const nueva: EscenaComparacion = { tipo: "comparacion", id: previa.id, fin: it.pos, magnitudes: mags.slice(-6) };
        escenas[idx] = nueva;
        porFamilia.set(it.familia, nueva);
      } else {
        const nueva: EscenaCifra = { tipo: "cifra", id: `cifra-${it.id}`, fin: it.pos, magnitud: it };
        escenas.push(nueva);
        porFamilia.set(it.familia, nueva);
      }
    }
  }
  for (const ps of listas) {
    const e: EscenaPasos = { tipo: "pasos", id: `pasos-${ps[0].id}`, fin: ps[ps.length - 1].pos, pasos: ps };
    escenas.push(e);
  }

  for (const d of DETECTORES) d({ tokens: toks, items, escenas, prefijo, desdeParcial });
  escenas.sort((a, b) => a.fin - b.fin);

  return { tokens: toks, items, escenas, foco: escenas[escenas.length - 1] ?? null };
}

// ---------------------------------------------------------------- formato

const fmt = new Map<number, Intl.NumberFormat>();
export function formatear(valor: number, decimales: number): string {
  let f = fmt.get(decimales);
  if (!f) {
    f = new Intl.NumberFormat("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    fmt.set(decimales, f);
  }
  return f.format(valor);
}

/** Valor para mostrar: compacta «1.500.000» en «1,5 millones». */
export function presentar(m: ItemMagnitud): { valor: number; decimales: number; escala: string | null } {
  if (m.escala) return { valor: m.valor, decimales: m.decimales, escala: m.escala };
  const v = m.valor;
  if (v >= 1e9) return { valor: v / 1e9, decimales: v % 1e9 ? 1 : 0, escala: "mil millones" };
  if (v >= 1e6) return { valor: v / 1e6, decimales: v % 1e6 ? 1 : 0, escala: v === 1e6 ? "millón" : "millones" };
  return { valor: v, decimales: m.decimales, escala: null };
}
