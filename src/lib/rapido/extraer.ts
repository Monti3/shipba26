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
 * Extensible: registrarDetector() suma escenas nuevas (Monto, Proporción,
 * Variación…) sin tocar este núcleo; las piezas visuales se registran aparte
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
const RE_TOK = new RegExp(
  `(US\\$|U\\$S|\\$|€|%|°|º)|(\\d+(?:[.,]\\d+)*)|([${L}]+(?:\\.[${L}]+)+\\.?)|([${L}]+)|([.,;:!?¿¡…\\n—])`,
  "g",
);

export function tokenizar(texto: string): Tok[] {
  const out: Tok[] = [];
  for (const m of texto.matchAll(RE_TOK)) {
    const ini = m.index ?? 0;
    if (m[1]) out.push({ raw: m[1], n: m[1].toLowerCase(), t: "sym", ini });
    else if (m[2]) out.push({ raw: m[2], n: m[2], t: "num", ini });
    else if (m[3] || m[4]) {
      const raw = (m[3] || m[4])!;
      out.push({ raw, n: normalizar(raw), t: "w", ini });
    } else out.push({ raw: m[5]!, n: m[5]!, t: "p", ini });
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
const U = (unidad: string, familia: string, antes = false): Unidad => ({ unidad, familia, antes });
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
  veces: U("×", "veces"),
  kwh: U("kWh", "energia"), mw: U("MW", "potencia"), hectareas: U("ha", "superficie"),
  calorias: U("kcal", "energia"), kcal: U("kcal", "energia"), bpm: U("bpm", "pulso"), pisos: U("pisos", "pisos"),
};
const MONEDA_ANTES: Record<string, Unidad> = { $: PESOS, "us$": DOLARES, u$s: DOLARES, usd: DOLARES, "€": U("€", "dinero:€", true) };
const ESCALAS: Record<string, number> = {
  mil: 1e3, k: 1e3, luca: 1e3, lucas: 1e3,
  millon: 1e6, millones: 1e6, palo: 1e6, palos: 1e6,
  billon: 1e12, billones: 1e12,
};
const JERGA_DINERO = new Set(["luca", "lucas", "palo", "palos"]);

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

/** Cardinales dichos con palabras: «ciento sesenta», «treinta y cinco», «mil quinientos», «dos mil veintidós». */
function leerPalabras(toks: Tok[], i: number): { valor: number; fin: number; solo1: boolean } | null {
  let total = 0;
  let actual = 0;
  let j = i;
  let leidas = 0;
  let solo1 = true;
  while (j < toks.length && toks[j].t === "w") {
    const w = toks[j].n;
    if (w in NUM_PALABRA) {
      actual += NUM_PALABRA[w];
      if (NUM_PALABRA[w] !== 1) solo1 = false;
    } else if (w === "mil" && toks[j + 1]?.n !== "millones") {
      total += (actual || 1) * 1000;
      actual = 0;
      solo1 = false;
    } else if (w === "y" && leidas > 0 && (toks[j + 1]?.n ?? "") in NUM_PALABRA) {
      // «treinta y cinco»
    } else break;
    leidas++;
    j++;
  }
  if (!leidas) return null;
  return { valor: total + actual, fin: j, solo1 };
}

function frase(toks: Tok[], i: number, lista: string[]): number {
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

function recortar(palabras: string[]): string[] {
  let a = 0;
  let b = palabras.length;
  while (a < b && PREPS_BORDE.has(normalizar(palabras[a]))) a++;
  while (b > a && PREPS_BORDE.has(normalizar(palabras[b - 1]))) b--;
  return palabras.slice(a, b);
}

function contextoAntes(toks: Tok[], desde: number, limite: number, max = 4): string {
  const palabras: string[] = [];
  for (let k = desde - 1; k >= limite && palabras.length < max; k--) {
    const t = toks[k];
    if (t.t !== "w" || CORTES.has(t.n)) break;
    palabras.unshift(t.raw);
  }
  const limpio = recortar(palabras);
  return limpio.join(" ").toLowerCase();
}

function contextoDespues(toks: Tok[], desde: number, max = 4): string {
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
    let valor: number | null = null;
    let decimales = 0;
    let j = i;
    let esPalabra = false;
    let esAnioPosible = false;
    if (t.t === "num") {
      const c = leerCifra(t.raw);
      valor = c.valor;
      decimales = c.decimales;
      j = i + 1;
      esAnioPosible = /^\d{4}$/.test(t.raw) && valor >= 1800 && valor <= 2100;
    } else if (t.t === "w" && (t.n in NUM_PALABRA || t.n === "mil")) {
      const p = leerPalabras(toks, i);
      // «un»/«una» sueltos son artículos; solo valen antes de una escala («un millón»).
      if (p && (!p.solo1 || (toks[p.fin]?.n ?? "") in ESCALAS)) {
        valor = p.valor;
        j = p.fin;
        esPalabra = true;
        esAnioPosible = valor >= 1800 && valor <= 2100 && t.n === "dos";
      }
    }
    if (valor === null || !Number.isFinite(valor)) continue;

    // Contraejemplos: identificadores («ruta 9», «iPhone 15»).
    const previo = toks[i - 1];
    if (previo && IDENT.has(previo.n)) {
      i = j - 1;
      continue;
    }

    // Moneda antes: «$ 1.500», «US$ 300», «USD 300».
    let unidad: Unidad | null = previo ? (MONEDA_ANTES[previo.n] ?? null) : null;

    // Escala: «2,5 millones», «mil millones», «20 mil», «diez lucas», «un millón y medio».
    let escala: string | null = null;
    let factor = 1;
    if (toks[j]?.t === "w" && toks[j].n in ESCALAS) {
      escala = toks[j].raw.toLowerCase();
      factor = ESCALAS[toks[j].n];
      const jerga = JERGA_DINERO.has(toks[j].n);
      j++;
      if (escala === "mil" && toks[j]?.n === "millones") {
        escala = "mil millones";
        factor = 1e9;
        j++;
      }
      if (toks[j]?.n === "y" && (toks[j + 1]?.n === "medio" || toks[j + 1]?.n === "media")) {
        valor += 0.5;
        decimales = 1;
        j += 2;
      }
      if (jerga && !unidad) {
        const verdes = toks[j]?.n === "verdes" || (toks[j]?.n === "en" && toks[j + 1]?.n === "dolares");
        unidad = verdes ? DOLARES : PESOS;
        if (toks[j]?.n === "verdes") j++;
        escala = factor === 1e3 ? "mil" : "millones";
      }
    }

    // Unidad después.
    let aproxDespues = false;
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
      } else if (a?.t === "w" && a.n in UNIDADES) {
        unidad = UNIDADES[a.n];
        j++;
      } else if (escala && de && de.n in UNIDADES) {
        unidad = UNIDADES[de.n];
        j += 2;
      } else if (
        !esPalabra &&
        !esAnioPosible &&
        a?.t === "w" &&
        !STOP.has(a.n) &&
        a.n.length >= 3 &&
        a.raw[0] === a.raw[0].toLowerCase()
      ) {
        unidad = U(a.raw.toLowerCase(), `cosa:${a.n}`);
        j++;
      } else if (escala && de && !STOP.has(de.n) && de.n.length >= 3) {
        unidad = U(de.raw.toLowerCase(), `cosa:${de.n}`);
        j += 2;
      } else if (escala) {
        unidad = U("", "cantidad");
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

    // Año: cuatro cifras (o «dos mil veinte») sin unidad ni moneda.
    if (esAnioPosible && !unidad && !escala) {
      items.push({
        tipo: "anio",
        id: `${prefijo}anio-${nAnio++}`,
        pos: i,
        provisional: prov(i),
        anio: valor,
        etiqueta: contextoDespues(toks, j) || contextoAntes(toks, i, ultimoItemFin),
      });
      for (let k = i; k < j; k++) consumido[k] = 1;
      ultimoItemFin = j;
      i = j - 1;
      continue;
    }
    if (!unidad) continue;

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
      etiqueta: etiquetaDe(contextoAntes(toks, inicioEtiqueta, ultimoItemFin), contextoDespues(toks, j)),
      aprox: aproxDespues || haciaAtras(toks, inicioEtiqueta, ultimoItemFin, 3, APROX_ANTES),
      corrigeA: null,
    };

    // «se plancha a 160 grados durante 20 segundos»: sin contexto propio, hereda el del dato anterior.
    if (!nuevo.etiqueta) {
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
    // «primero que nada» es discurso, no un paso.
    if (ini && !(toks[i + ini]?.n === "que" && toks[i + ini + 1]?.n === "nada")) {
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

  for (const d of DETECTORES) d({ tokens: toks, items, escenas, prefijo });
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
