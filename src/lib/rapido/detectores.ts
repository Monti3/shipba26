/**
 * Carril rápido · detectores del catálogo (docs/taxonomia-charlas.md §5).
 *
 * Se registran al importar este módulo, en el orden de arbitraje del §0.8
 * (de más específico a más genérico): Embudo › Mercado › Variación (y Serie)
 * › Medidor/Rango › Proporción › Equivalencia › Lista de cantidades › Monto,
 * más Ranking, Versus y Pasos anunciados, que no compiten por cifras.
 *
 * Cada detector lee tokens e items del núcleo, arma su escena y «consume» las
 * cifras que usa: salen de las escenas Cifra/Comparación del núcleo, así una
 * misma cifra nunca se dibuja dos veces. Todos son conservadores: un falso
 * positivo en plena demo es peor que no mostrar nada.
 *
 * Puro TypeScript (sin React): se prueba con vitest.
 */

import {
  contextoAntes,
  contextoDespues,
  frase,
  leerNumero,
  registrarDetector,
  type ContextoDeteccion,
  type EscenaBase,
  type EscenaCifra,
  type EscenaComparacion,
  type EscenaLinea,
  type EscenaPasos,
  type Item,
  type ItemAnio,
  type ItemMagnitud,
  type Paso,
  type Tok,
} from "./extraer";
import { normalizar } from "./lugares";

// ---------------------------------------------------------------- escenas

/** Tono de un cambio: lima = mejora, coral = empeora, cian = neutro. */
export type Tono = "mejora" | "empeora" | "neutro";

export type EscenaVariacion = EscenaBase & {
  tipo: "variacion";
  /** valores: «de X a Y» · delta: «creció un 30 %» · factor: «el doble que». */
  modo: "valores" | "delta" | "factor";
  desde?: ItemMagnitud;
  hasta?: ItemMagnitud;
  /** Modo delta: lo que cambió («30 %», «8 kg»). */
  delta?: ItemMagnitud;
  /** Modo factor: ×k (0,5 = «la mitad»). */
  factor?: number;
  /** «más barato», «más rápido» (modo factor). */
  comparativo?: string;
  /** Contra qué («nosotros», «hace un año»). */
  referencia?: string;
  sube: boolean;
  tono: Tono;
  sujeto: string;
  periodo?: string;
  provisional: boolean;
};

export type PuntoSerie = { id: string; t: string; m: ItemMagnitud; proyeccion?: boolean };
export type EscenaSerie = EscenaBase & { tipo: "serie"; puntos: PuntoSerie[]; sujeto: string; tono: Tono; provisional: boolean };

export type EscenaProporcion = EscenaBase & {
  tipo: "proporcion";
  /** anillo: un % · grilla: «k de cada N» · barra: composición que suma 100. */
  modo: "anillo" | "grilla" | "barra";
  partes: ItemMagnitud[];
  /** «el resto en efectivo» (o lo que falta para 100). */
  resto?: { etiqueta: string; pct: number };
  provisional: boolean;
};

export type EscenaMonto = EscenaBase & {
  tipo: "monto";
  magnitud: ItemMagnitud;
  /** «durante cinco años». */
  plazo?: ItemMagnitud;
  /** «estamos levantando…»: el pedido del pitch. */
  ronda: boolean;
  provisional: boolean;
};

export type NivelMercado = { id: string; sigla: "TAM" | "SAM" | "SOM"; etiqueta: string; m: ItemMagnitud };
export type EscenaMercado = EscenaBase & { tipo: "mercado"; niveles: NivelMercado[]; provisional: boolean };

export type EtapaEmbudo = { id: string; etiqueta: string; m: ItemMagnitud };
export type EscenaEmbudo = EscenaBase & { tipo: "embudo"; etapas: EtapaEmbudo[]; provisional: boolean };

export type MarcaMedidor = { id: string; valor: number; etiqueta: string; m?: ItemMagnitud };
export type EscenaMedidor = EscenaBase & {
  tipo: "medidor";
  /** rango: banda · escala: «del 1 al 10» · meta: valor vs. objetivo · valor: aguja en una escala conocida. */
  modo: "rango" | "escala" | "meta" | "valor";
  titulo: string;
  min: number;
  max: number;
  /** Unidad para mostrar («°», «%», «pH», «US$»…). */
  unidad: string;
  unidadAntes: boolean;
  marcas: MarcaMedidor[];
  banda?: [number, number];
  /** Meta o límite (marca coral). */
  umbral?: { valor: number; etiqueta: string };
  /** Zonas de referencia (normal, fiebre…). */
  zonas?: { desde: number; hasta: number; etiqueta: string; alerta?: boolean }[];
  /** Escala de presentación (meta en millones: 1e6). */
  factor: number;
  escala: string | null;
  provisional: boolean;
};

export type EscenaEquivalencia = EscenaBase & {
  tipo: "equivalencia";
  n: ItemMagnitud;
  objeto: string;
  icono: Icono;
  /** El dato que se traduce («100 MW», «100.000 ha»). */
  original?: ItemMagnitud;
  provisional: boolean;
};
export type Icono = "casa" | "persona" | "auto" | "tierra" | "cancha" | "pileta" | "arbol" | "colectivo" | "avion" | "ciudad" | "botella" | "punto";

export type EscenaLista = EscenaBase & { tipo: "lista"; items: ItemMagnitud[]; provisional: boolean };

export type EscenaRanking = EscenaBase & {
  tipo: "ranking";
  posicion: number;
  total?: number;
  entidad: string;
  contexto: string;
  provisional: boolean;
};

export type LadoVersus = { titulo: string; puntos: string[] };
export type EscenaVersus = EscenaBase & { tipo: "versus"; izq: LadoVersus; der: LadoVersus; provisional: boolean };

export type EscenaExtra =
  | EscenaVariacion
  | EscenaSerie
  | EscenaProporcion
  | EscenaMonto
  | EscenaMercado
  | EscenaEmbudo
  | EscenaMedidor
  | EscenaEquivalencia
  | EscenaLista
  | EscenaRanking
  | EscenaVersus;

// ---------------------------------------------------------------- utilidades

const FIN_ORACION = /[.!?\n]/;
const esFin = (t: Tok | undefined) => !t || (t.t === "p" && FIN_ORACION.test(t.raw));

/** Cifras ya usadas por un detector en esta extracción. */
const USADAS = new WeakMap<object, Set<string>>();
const usadas = (ctx: ContextoDeteccion) => {
  let u = USADAS.get(ctx.items);
  if (!u) USADAS.set(ctx.items, (u = new Set()));
  return u;
};

function provisionalEn(ctx: ContextoDeteccion, pos: number): boolean {
  const t = ctx.tokens[pos];
  return !!t && t.ini >= (ctx.desdeParcial ?? Infinity);
}

/** Saca estas cifras de las escenas Cifra/Comparación del núcleo (y años de la Línea). */
function consumir(ctx: ContextoDeteccion, ids: Iterable<string>): void {
  const set = usadas(ctx);
  const nuevos = new Set(ids);
  for (const id of nuevos) set.add(id);
  for (let k = ctx.escenas.length - 1; k >= 0; k--) {
    const e = ctx.escenas[k];
    if (e.tipo === "cifra") {
      if (nuevos.has((e as EscenaCifra).magnitud.id)) ctx.escenas.splice(k, 1);
    } else if (e.tipo === "comparacion") {
      const c = e as EscenaComparacion;
      const resto = c.magnitudes.filter((m) => !nuevos.has(m.id));
      if (resto.length === c.magnitudes.length) continue;
      if (!resto.length) ctx.escenas.splice(k, 1);
      else if (resto.length === 1) {
        const cifra: EscenaCifra = { tipo: "cifra", id: c.id, fin: resto[0].pos, magnitud: resto[0] };
        ctx.escenas[k] = cifra;
      } else ctx.escenas[k] = { ...c, magnitudes: resto, fin: resto[resto.length - 1].pos } as EscenaComparacion;
    } else if (e.tipo === "linea") {
      const l = e as EscenaLinea;
      const resto = l.anios.filter((a) => !nuevos.has(a.id));
      if (resto.length === l.anios.length) continue;
      if (!resto.length) ctx.escenas.splice(k, 1);
      else ctx.escenas[k] = { ...l, anios: resto, fin: resto[resto.length - 1].pos } as EscenaLinea;
    }
  }
}

function agregar(ctx: ContextoDeteccion, e: EscenaExtra | EscenaPasos): void {
  ctx.escenas.push(e);
}

const usada = (ctx: ContextoDeteccion, id: string) => usadas(ctx).has(id);

function magnitudEn(ctx: ContextoDeteccion, pos: number): ItemMagnitud | undefined {
  return ctx.items.find((it): it is ItemMagnitud => it.tipo === "magnitud" && it.pos === pos);
}
function itemEn(ctx: ContextoDeteccion, pos: number): Item | undefined {
  return ctx.items.find((it) => it.pos === pos);
}
let nSint = 0;
/** Cifra sintética para un número suelto («de mil a mil cuatrocientos»). */
function sintetica(
  ctx: ContextoDeteccion,
  pos: number,
  base: Partial<ItemMagnitud> & { valor: number },
  id: string,
): ItemMagnitud {
  nSint++;
  return {
    tipo: "magnitud",
    id,
    pos,
    provisional: provisionalEn(ctx, pos),
    decimales: base.valor % 1 ? 1 : 0,
    escala: null,
    factor: 1,
    unidad: "",
    unidadAntes: false,
    familia: "cantidad",
    etiqueta: "",
    aprox: false,
    corrigeA: null,
    ...base,
  };
}

/** Número en `pos`: el item del núcleo o uno suelto leído en el momento. */
function valorEn(ctx: ContextoDeteccion, pos: number, idSint: string): { m: ItemMagnitud; fin: number; suelto: boolean } | null {
  const it = itemEn(ctx, pos);
  if (it?.tipo === "anio" || it?.tipo === "lugar") return null;
  if (it?.tipo === "magnitud") return { m: it, fin: it.hasta ?? pos + 1, suelto: false };
  const n = leerNumero(ctx.tokens, pos, ctx.tokens[pos]?.n === "uno");
  if (!n) return null;
  return {
    m: sintetica(ctx, pos, { valor: n.valor, decimales: n.decimales, escala: n.escala, factor: n.factor }, idSint),
    fin: n.fin,
    suelto: true,
  };
}

/** Un número suelto hereda unidad (y escala, si hace falta) del otro extremo. */
function heredar(m: ItemMagnitud, de: ItemMagnitud): ItemMagnitud {
  const out = { ...m, unidad: de.unidad, unidadAntes: de.unidadAntes, familia: de.familia };
  if (!m.escala && de.factor > 1 && m.valor < 1000) {
    out.escala = de.escala;
    out.factor = de.factor;
  }
  return out;
}

const valorReal = (m: ItemMagnitud) => m.valor * m.factor;

function oracionDe(toks: Tok[], pos: number): [number, number] {
  let a = pos;
  while (a > 0 && !esFin(toks[a - 1])) a--;
  let b = pos;
  while (b < toks.length && !esFin(toks[b])) b++;
  return [a, b];
}

function palabras(toks: Tok[], desde: number, hasta: number, max = 6): string {
  const out: string[] = [];
  for (let k = desde; k < hasta && out.length < max; k++) {
    const t = toks[k];
    if (t.t === "p") {
      if (out.length) break;
      continue;
    }
    out.push(t.raw);
  }
  return out.join(" ");
}

const ARTS = new Set(["el", "la", "los", "las", "lo", "un", "una", "y", "que", "pero", "entonces", "se", "nos", "me", "ya", "hoy", "es", "son", "fue"]);
function limpiarSujeto(s: string): string {
  const ws = s.split(" ").filter(Boolean);
  while (ws.length && ARTS.has(normalizar(ws[0]))) ws.shift();
  while (ws.length && ARTS.has(normalizar(ws[ws.length - 1]))) ws.pop();
  return ws.join(" ");
}

// ---------------------------------------------------------------- vocabulario de cambio

const SUBE = /^(sub|crec|crez|aument|increment|gan[eoéó]|gana|multiplic|duplic|triplic|cuadruplic|mejor|escal|salt|trep|dispar|agrand)/;
const BAJA = /^(baj|cay|cai|cae|ca[ií]|redu|reduj|disminu|perd|achic|recort|desplom|hund|empeor|ahorr)/;
const CAMBIO = /^(pas|sub|baj|crec|crez|cay|cai|cae|aument|increment|redu|disminu|llev|salt|mejor|empeor|multiplic|achic|fuimos|vamos|fue|tard|recort|bajamos|pasamos)/;
/** Cosas en las que bajar es bueno. */
const BAJAR_ES_BUENO =
  /(latencia|demora|espera|tiempo|costo|coste|gasto|precio|defecto|error|falla|rotacion|churn|abandono|deuda|pobreza|inflacion|desempleo|emision|perdida|riesgo|consumo|tarda|incidente|bug|cac|kilos|peso|grasa)/;
/** Cosas en las que subir es bueno. */
const SUBIR_ES_BUENO =
  /(usuario|cliente|seguidor|venta|factur|ingreso|persona|equipo|conversion|retencion|rinde|rendimiento|margen|mrr|arr|ganancia|descarga|visita|alumno|egreso|uptime|precision|exportac|produc)/;

function tono(sube: boolean, contexto: string): Tono {
  const c = normalizar(contexto);
  if (BAJAR_ES_BUENO.test(c)) return sube ? "empeora" : "mejora";
  if (SUBIR_ES_BUENO.test(c)) return sube ? "mejora" : "empeora";
  return "neutro";
}

/** Sujeto del cambio: lo que va desde el comienzo de la cláusula hasta el verbo. */
function sujetoAntes(toks: Tok[], hasta: number, limite: number): string {
  const ws: string[] = [];
  for (let k = hasta - 1; k >= Math.max(limite, hasta - 6); k--) {
    const t = toks[k];
    if (t.t === "p") break;
    if (t.t !== "w") break;
    ws.unshift(t.raw);
  }
  // Saca el verbo de cambio y lo que lo sigue («bajamos la latencia» → «la latencia»).
  const sinVerbo = ws.filter((w) => {
    const n = normalizar(w);
    if (CAMBIO.test(n) && !(w[0] !== w[0].toLowerCase() && ws.indexOf(w) > 0)) return false;
    // verbos conjugados: «vendió», «producía», «crecieron», «bajamos»
    return !/(o|aron|ieron|amos|emos|imos|aba|ia|ian|aban)$/.test(n) || w[0] !== w[0].toLowerCase() && ws.indexOf(w) > 0 || !/(ó|ía|aron|ieron|amos|emos|imos|aba|aban|ían)$/.test(w.toLowerCase());
  });
  return limpiarSujeto(sinVerbo.join(" "));
}

function periodoDespues(ctx: ContextoDeteccion, j: number): { texto: string; fin: number; ids: string[] } | null {
  const toks = ctx.tokens;
  if (!["en", "durante"].includes(toks[j]?.n ?? "")) return null;
  // «en un año», «en seis meses», «en una semana», «mes a mes»
  const n = leerNumero(toks, j + 1, true);
  if (n && /^(anos?|meses|mes|semanas?|dias?|horas?|minutos?|trimestres?)$/.test(toks[n.fin]?.n ?? "")) {
    const it = magnitudEn(ctx, j + 1);
    return { texto: palabras(toks, j, n.fin + 1, 4).toLowerCase(), fin: n.fin + 1, ids: it ? [it.id] : [] };
  }
  return null;
}

/** «temperatura va a estar» → «temperatura»: corta en el primer verbo auxiliar. */
function tituloCorto(s: string): string {
  const ws = limpiarSujeto(s).split(" ").filter(Boolean);
  const k = ws.findIndex((w) => /^(va|van|vas|es|son|fue|esta|estan|estar|anda|andan|suele|puede|deberia|tiene|tienen|ronda|oscila|varia)$/.test(normalizar(w)));
  return (k > 0 ? ws.slice(0, k) : ws).join(" ").replace(/^(mañana|hoy|ayer) /i, "");
}

// ---------------------------------------------------------------- P-15 Embudo

/**
 * «De mil personas que entran, cien se registran y diez terminan pagando.»
 * ≥ 3 cantidades decrecientes encadenadas en una oración, empezando por «de N…».
 */
function detectarEmbudo(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].n !== "de") continue;
    const primero = valorEn(ctx, i + 1, `${ctx.prefijo}emb-${i}-0`);
    if (!primero || primero.m.familia.startsWith("dinero") || primero.m.familia === "porcentaje") continue;
    const [, finOr] = oracionDe(toks, i);
    // Etiqueta de la primera etapa: «que entran» o el sustantivo.
    let k = primero.fin;
    let etiqueta0 = primero.m.familia.startsWith("cosa:") ? "" : "";
    if (toks[k]?.n === "que") {
      etiqueta0 = palabras(toks, k + 1, finOr, 2);
      k += 1;
    }
    const etapas: { m: ItemMagnitud; etiqueta: string; fin: number }[] = [
      { m: primero.m, etiqueta: limpiarSujeto(etiqueta0) || primero.m.unidad, fin: primero.fin },
    ];
    // Siguientes: números sueltos (o de la misma familia) que bajan, seguidos de un verbo.
    for (let q = k; q < finOr; q++) {
      const t = toks[q];
      if (t.t !== "num" && t.t !== "w") continue;
      const v = valorEn(ctx, q, `${ctx.prefijo}emb-${i}-${etapas.length}`);
      if (!v || (!v.suelto && v.m.familia !== primero.m.familia)) continue;
      const ant = etapas[etapas.length - 1].m;
      const valor = v.m.valor * v.m.factor;
      if (!(valor < valorReal(ant)) || valor <= 0) break;
      let desde = v.fin;
      if (!v.suelto && v.m.familia === primero.m.familia) desde = v.fin;
      // «se registran», «terminan pagando», «pagan»
      const etq = palabras(toks, desde, finOr, 3)
        .split(/\s+(?:y|e)\s+/)[0]
        .replace(/\s+(y|e|que)$/i, "")
        .trim();
      if (!etq) break;
      const m = v.suelto ? heredar(v.m, primero.m) : v.m;
      etapas.push({ m: { ...m, escala: null, factor: 1, valor }, etiqueta: etq, fin: v.fin });
      q = v.fin - 1;
    }
    if (etapas.length < 3) continue;
    consumir(
      ctx,
      etapas.filter((e) => !e.m.id.includes("emb-")).map((e) => e.m.id),
    );
    const ult = etapas[etapas.length - 1];
    const esc: EscenaEmbudo = {
      tipo: "embudo",
      id: `embudo-${ctx.prefijo}${i}`,
      fin: ult.fin - 1,
      etapas: etapas.map((e, n) => ({ id: `${ctx.prefijo}emb-${i}-${n}`, etiqueta: e.etiqueta, m: e.m })),
      provisional: provisionalEn(ctx, ult.fin - 1),
    };
    agregar(ctx, esc);
    i = finOr;
  }
}

// ---------------------------------------------------------------- P-16 Mercado

const MERCADO = ["mercado", "tam", "sam", "som", "nicho", "apuntamos", "segmento", "direccionable", "alcanzable", "capturar", "capturamos"];
function detectarMercado(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  let ancla = -1;
  for (let i = 0; i < toks.length; i++) {
    if (!MERCADO.includes(toks[i].n)) continue;
    if (toks[i].n === "mercado" && (toks[i + 1]?.n === "libre" || toks[i - 1]?.n === "supermercado")) continue;
    ancla = i;
    break;
  }
  if (ancla < 0) return;
  const [ini] = oracionDe(toks, ancla);
  // Montos desde la oración del ancla, mientras sigan apareciendo palabras de mercado cerca.
  const niveles: { m: ItemMagnitud; sigla?: "TAM" | "SAM" | "SOM"; etiqueta: string }[] = [];
  let ultimoAncla = ancla;
  for (const it of ctx.items) {
    if (it.tipo !== "magnitud" || it.pos < ini || usada(ctx, it.id) || !it.familia.startsWith("dinero")) continue;
    if (it.pos - ultimoAncla > 22) break;
    // Palabra de mercado más cercana antes del monto.
    let sigla: "TAM" | "SAM" | "SOM" | undefined;
    let etq = "";
    for (let k = it.pos - 1; k >= Math.max(ini, it.pos - 8); k--) {
      const n = toks[k].n;
      if (n === "tam" || n === "sam" || n === "som") {
        sigla = n.toUpperCase() as "TAM";
        break;
      }
      if (MERCADO.includes(n)) {
        etq = n === "apuntamos" ? "objetivo" : n === "capturar" || n === "capturamos" ? "capturable" : toks[k].raw.toLowerCase();
        ultimoAncla = k;
        break;
      }
    }
    if (!sigla && !etq) continue;
    if (sigla) ultimoAncla = it.pos;
    niveles.push({ m: it, sigla, etiqueta: etq || sigla!.toLowerCase() });
    if (niveles.length === 3) break;
  }
  if (!niveles.length) return;
  // Sin siglas dichas: TAM › SAM › SOM por tamaño.
  const orden = [...niveles].sort((a, b) => valorReal(b.m) - valorReal(a.m));
  const siglas: ("TAM" | "SAM" | "SOM")[] = ["TAM", "SAM", "SOM"];
  if (orden.length === 2 && !orden.some((n) => n.sigla)) {
    // dos niveles: mercado total y el que se apunta
    orden[0].sigla = "TAM";
    orden[1].sigla = /nicho|objetivo|capturable|segmento/.test(orden[1].etiqueta) ? "SAM" : "SAM";
  }
  orden.forEach((n, k) => (n.sigla ??= siglas[k]));
  consumir(ctx, niveles.map((n) => n.m.id));
  const ult = niveles[niveles.length - 1].m;
  agregar(ctx, {
    tipo: "mercado",
    id: `mercado-${niveles[0].m.id}`,
    fin: ult.pos,
    niveles: orden.map((n) => ({ id: n.m.id, sigla: n.sigla!, etiqueta: n.etiqueta, m: n.m })),
    provisional: niveles.some((n) => n.m.provisional),
  } satisfies EscenaMercado);
}

// ---------------------------------------------------------------- P-04 Variación · P-12 Serie

const FACTORES: Record<string, number> = { doble: 2, triple: 3, cuadruple: 4, quintuple: 5 };
const VERBO_FACTOR: Record<string, number> = { duplic: 2, triplic: 3, cuadruplic: 4 };
const MENOS_ADJ = /^(barat|chic|lent|livian|cort|men|pequen|baj|angost|fin)/;

function detectarVariacion(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  const variaciones: EscenaVariacion[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const [iniOr, finOr] = oracionDe(toks, i);

    // --- «(verbo) de X a Y»
    if ((t.n === "de" || t.n === "del") && i + 1 < toks.length) {
      let verbo = -1;
      for (let k = i - 1; k >= Math.max(iniOr, i - 5); k--) {
        if (toks[k].t === "w" && CAMBIO.test(toks[k].n)) {
          verbo = k;
          break;
        }
      }
      if (verbo < 0) continue;
      const x = valorEn(ctx, i + 1, `${ctx.prefijo}var-${i}-a`);
      if (!x || usada(ctx, x.m.id)) continue;
      let k = x.fin;
      if (toks[k]?.n !== "a" && toks[k]?.n !== "al" && toks[k]?.n !== "hasta") continue;
      k++;
      let aprox = false;
      let menosDe = "";
      const mas = frase(toks, k, ["menos de", "mas de", "casi", "unos", "unas", "cerca de"]);
      if (mas) {
        aprox = true;
        menosDe = toks.slice(k, k + mas).map((w) => w.raw).join(" ");
        k += mas;
      }
      const y = valorEn(ctx, k, `${ctx.prefijo}var-${i}-b`);
      if (!y || usada(ctx, y.m.id)) continue;
      let desde = x.m;
      let hasta = y.m;
      if (x.suelto && !y.suelto) desde = heredar(desde, hasta);
      else if (y.suelto && !x.suelto) hasta = heredar(hasta, desde);
      else if (!x.suelto && !y.suelto && x.m.familia !== y.m.familia) continue;
      if (aprox) hasta = { ...hasta, aprox: true, etiqueta: menosDe };
      const vx = valorReal(desde);
      const vy = valorReal(hasta);
      if (vx === vy || vx < 0 || vy < 0) continue;
      const per = periodoDespues(ctx, y.fin);
      const sujeto = sujetoAntes(toks, i, iniOr) || hasta.unidad || desde.unidad;
      const sube = vy > vx;
      const ids = [desde.id, hasta.id, ...(per?.ids ?? [])];
      const fin = (per?.fin ?? y.fin) - 1;
      const v: EscenaVariacion = {
        tipo: "variacion",
        id: `variacion-${ctx.prefijo}${i}`,
        fin,
        modo: "valores",
        desde,
        hasta,
        sube,
        tono: tono(sube, `${sujeto} ${hasta.unidad} ${desde.etiqueta}`),
        sujeto,
        periodo: per?.texto,
        provisional: provisionalEn(ctx, fin),
      };
      consumir(ctx, ids);
      variaciones.push(v);
      i = fin;
      continue;
    }

    // --- «creció un 30 %», «bajé ocho kilos», «se cayó un treinta por ciento»
    if (t.t === "w" && (SUBE.test(t.n) || BAJA.test(t.n)) && !(t.n in FACTORES)) {
      let k = i + 1;
      const rel = frase(toks, k, ["un", "una", "el", "casi", "mas de", "un poco mas de", "otro", "otra"]);
      k += rel;
      const m = magnitudEn(ctx, k);
      if (!m || usada(ctx, m.id) || m.forma === "de_cada" || m.familia.startsWith("dinero") && !rel) continue;
      if (toks[k - 1]?.n === "de" || toks[k - 1]?.n === "a") continue;
      const sube = SUBE.test(t.n);
      const per = periodoDespues(ctx, m.hasta ?? k + 1);
      const sujeto = sujetoAntes(toks, i, iniOr) || (m.familia.startsWith("cosa:") ? m.unidad : "");
      const fin = (per?.fin ?? m.hasta ?? k + 1) - 1;
      consumir(ctx, [m.id, ...(per?.ids ?? [])]);
      variaciones.push({
        tipo: "variacion",
        id: `variacion-${ctx.prefijo}${i}`,
        fin,
        modo: "delta",
        delta: m,
        sube,
        tono: tono(sube, `${sujeto} ${m.unidad} ${toks[i].n}`),
        sujeto,
        periodo: per?.texto ?? (m.periodo ? `por ${m.periodo}` : undefined),
        provisional: provisionalEn(ctx, fin),
      });
      i = fin;
      continue;
    }

    // --- factores: «el doble que», «diez veces más barato que», «se duplicó», «la mitad que»
    let factor = 0;
    let finF = -1;
    let comparativo = "";
    if ((t.n === "el" || t.n === "un") && toks[i + 1]?.n in FACTORES) {
      factor = FACTORES[toks[i + 1].n];
      finF = i + 2;
    } else if (t.n === "la" && toks[i + 1]?.n === "mitad" && ["que", "hace", "de lo que"].includes(toks[i + 2]?.n ?? "")) {
      factor = 0.5;
      finF = i + 2;
    } else if (t.t === "w") {
      const raiz = Object.keys(VERBO_FACTOR).find((r) => t.n.startsWith(r));
      if (raiz) {
        factor = VERBO_FACTOR[raiz];
        finF = i + 1;
      } else {
        const n = leerNumero(toks, i);
        if (n && !n.escala && toks[n.fin]?.n === "veces" && (toks[n.fin + 1]?.n === "mas" || toks[n.fin + 1]?.n === "menos")) {
          const adj = toks[n.fin + 2];
          const menos = toks[n.fin + 1].n === "menos" || (adj && MENOS_ADJ.test(adj.n));
          factor = menos ? 1 / n.valor : n.valor;
          comparativo = adj?.t === "w" && adj.n !== "que" ? `${toks[n.fin + 1].raw} ${adj.raw}` : toks[n.fin + 1].raw;
          finF = n.fin + (adj?.t === "w" && adj.n !== "que" ? 3 : 2);
        }
      }
    }
    if (factor && finF > 0) {
      // Necesita un referente: «que X», «hace N años», «en N años», o el verbo («se duplicó»).
      const esVerbo = Object.keys(VERBO_FACTOR).some((r) => t.n.startsWith(r));
      let referencia = "";
      let fin = finF;
      if (toks[finF]?.n === "que" || toks[finF]?.n === "hace") {
        const desde = toks[finF].n === "que" ? finF + 1 : finF;
        referencia = limpiarSujeto(palabras(toks, desde, finOr, 4));
        fin = Math.min(finOr, desde + referencia.split(" ").length + 1);
      }
      if (!referencia && !esVerbo) continue;
      // Las cifras de la referencia («que un milímetro», «hace cinco años») son parte de la pieza.
      consumir(
        ctx,
        ctx.items.filter((it) => it.tipo === "magnitud" && it.pos >= finF && it.pos < fin).map((it) => it.id),
      );
      const per = periodoDespues(ctx, finF) ?? (toks[i - 1]?.n === "se" ? null : null);
      let antesV = i;
      if (toks[i - 1]?.n === "se") antesV = i - 1;
      let sujeto = sujetoAntes(toks, antesV, iniOr);
      // «En diez años esa plata se duplica»: el período va antes.
      let periodo = per?.texto;
      const pre = sujeto.match(/^en (\S+ (?:anos|años|meses|semanas|dias|días))\s*(.*)$/i);
      if (pre) {
        periodo = `en ${pre[1]}`;
        sujeto = limpiarSujeto(pre[2]);
      }
      // «es diez veces…»: el verbo copulativo no es sujeto.
      sujeto = limpiarSujeto(sujeto.replace(/\b(es|son|crece|crecen|vendio|vendió|creció|producia|producía|anda|va|corre)\b/gi, "").replace(/\s+/g, " "));
      if (factor === 0.5 && !comparativo) comparativo = "la mitad";
      // Lo que se comparaba antes en la oración (cifras) lo absorbe: «… cien veces más chica que un milímetro».
      const sube = factor >= 1;
      variaciones.push({
        tipo: "variacion",
        id: `variacion-${ctx.prefijo}f${i}`,
        fin: fin - 1,
        modo: "factor",
        factor,
        comparativo: comparativo || (factor >= 1 ? "más" : "menos"),
        referencia: referencia || "antes",
        sube,
        tono: "neutro",
        sujeto,
        periodo,
        provisional: provisionalEn(ctx, fin - 1),
      });
      i = fin - 1;
    }
  }

  // --- Serie: una variación «de X a Y» que recibe un tercer punto («… y este año llegamos a Z»).
  for (const v of variaciones) {
    if (v.modo !== "valores" || !v.desde || !v.hasta) continue;
    const puntos: PuntoSerie[] = [
      { id: v.desde.id, t: "antes", m: v.desde },
      { id: v.hasta.id, t: v.periodo ? v.periodo.replace(/^en /, "a ") : "después", m: v.hasta },
    ];
    let k = v.fin + 1;
    let ultimoFin = v.fin;
    while (k < toks.length && k - ultimoFin < 16 && puntos.length < 8) {
      const anclas = ["este ano", "ahora", "hoy", "el ano que viene", "el proximo ano", "a fin de ano", "ya"];
      const a = frase(toks, k, anclas);
      if (!a) {
        k++;
        continue;
      }
      const ancla = toks.slice(k, k + a).map((w) => w.raw).join(" ").toLowerCase();
      let q = k + a;
      q += frase(toks, q, ["llegamos a", "llego a", "estamos en", "vamos por", "son", "somos", "tenemos", "esperamos", "esperamos llegar a", "queremos llegar a", "a"]);
      const z = valorEn(ctx, q, `${ctx.prefijo}serie-${v.id}-${puntos.length}`);
      if (!z || (!z.suelto && z.m.familia !== v.hasta.familia)) {
        k = q + 1;
        continue;
      }
      const m = z.suelto ? heredar(z.m, v.hasta) : z.m;
      puntos.push({ id: m.id, t: ancla, m, proyeccion: /viene|proximo|próximo|esperamos|queremos/.test(normalizar(ancla + " " + toks.slice(k, q).map((w) => w.n).join(" "))) });
      consumir(ctx, [m.id]);
      ultimoFin = z.fin - 1;
      k = z.fin;
    }
    if (puntos.length < 3) continue;
    const idx = variaciones.indexOf(v);
    const serie: EscenaSerie = {
      tipo: "serie",
      id: v.id.replace("variacion", "serie"),
      fin: ultimoFin,
      puntos,
      sujeto: v.sujeto,
      tono: v.tono,
      provisional: provisionalEn(ctx, ultimoFin),
    };
    (variaciones as EscenaBase[])[idx] = serie;
  }
  ctx.escenas.push(...(variaciones as EscenaBase[]));
}

/**
 * Serie anclada a años: «en el veintidós cien, en el veintitrés trescientos y
 * este año mil». ≥ 3 puntos (año o «este año» + número).
 */
function detectarSerieAnual(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  const anios = ctx.items.filter((it): it is ItemAnio => it.tipo === "anio" && !usada(ctx, it.id));
  type P = { anio: ItemAnio | null; t: string; m: ItemMagnitud; fin: number };
  const puntos: P[] = [];
  const cerrar = () => {
    if (puntos.length >= 3) {
      const base = puntos.find((p) => !p.m.id.includes("sa-"))?.m ?? puntos[puntos.length - 1].m;
      const ms = puntos.map((p) => (p.m.id.includes("sa-") && base.unidad ? heredar(p.m, base) : p.m));
      consumir(ctx, [...puntos.map((p) => p.m.id), ...puntos.flatMap((p) => (p.anio ? [p.anio.id] : []))]);
      const fin = puntos[puntos.length - 1].fin;
      agregar(ctx, {
        tipo: "serie",
        id: `serie-${puntos[0].anio?.id ?? puntos[0].m.id}`,
        fin,
        puntos: puntos.map((p, n) => ({ id: ms[n].id, t: p.t, m: ms[n] })),
        sujeto: "",
        tono: "neutro",
        provisional: provisionalEn(ctx, fin),
      } satisfies EscenaSerie);
    }
    puntos.length = 0;
  };
  const leerPunto = (anio: ItemAnio | null, t: string, desde: number): P | null => {
    let q = desde;
    if (toks[q]?.t === "p" && toks[q].raw === ",") q++;
    q += frase(toks, q, ["fueron", "eran", "tuvimos", "teniamos", "hicimos", "vendimos", "facturamos", "sumamos", "eramos", "llegamos a", "son", "somos", "vamos por"]);
    const z = valorEn(ctx, q, `${ctx.prefijo}sa-${q}`);
    if (!z || usada(ctx, z.m.id)) return null;
    return { anio, t, m: z.m, fin: z.fin - 1 };
  };
  let ultimo = -1;
  for (let i = 0; i < toks.length; i++) {
    const a = anios.find((x) => x.pos === i);
    let p: P | null = null;
    if (a) p = leerPunto(a, String(a.anio), a.hasta ?? i + 1);
    else {
      const ancla = frase(toks, i, ["este ano", "el ano pasado", "hoy", "el ano que viene"]);
      if (ancla && puntos.length >= 2) {
        p = leerPunto(null, toks.slice(i, i + ancla).map((w) => w.raw).join(" ").toLowerCase(), i + ancla);
      }
    }
    if (!p) continue;
    if (ultimo >= 0 && i - ultimo > 14) cerrar();
    const fam = puntos.find((x) => !x.m.id.includes("sa-"))?.m.familia;
    if (fam && !p.m.id.includes("sa-") && p.m.familia !== fam) cerrar();
    puntos.push(p);
    ultimo = p.fin;
    i = p.fin;
  }
  cerrar();
}

// ---------------------------------------------------------------- P-10 Medidor / rango

function detectarMedidor(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const [iniOr, finOr] = oracionDe(toks, i);

    // «entre veinte y treinta grados» · «de diez a doce horas» (sin verbo de cambio)
    if (t.n === "entre" || ((t.n === "de" || t.n === "del") && !(toks[i - 1] && CAMBIO.test(toks[i - 1].n)))) {
      const x = valorEn(ctx, i + 1, `${ctx.prefijo}rng-${i}-a`);
      if (!x || usada(ctx, x.m.id)) continue;
      const sep = toks[x.fin]?.n;
      if (!(t.n === "entre" ? sep === "y" : sep === "a" || sep === "al")) continue;
      const y = valorEn(ctx, x.fin + 1, `${ctx.prefijo}rng-${i}-b`);
      if (!y || usada(ctx, y.m.id)) continue;
      // «del uno al diez»: escala
      if (x.suelto && y.suelto) {
        const resto = toks.slice(y.fin, Math.min(toks.length, y.fin + 14));
        const esPregunta = resto.some((w) => w.raw === "?" || w.raw === "¿" || /^(cuanto|cuan|califi|puntu|nota|vot|elij|pong)/.test(w.n));
        if ((x.m.valor === 1 || x.m.valor === 0) && [5, 10, 100].includes(y.m.valor) && (t.n === "del" || t.n === "de") && esPregunta) {
          const pregunta = toks
            .slice(y.fin, Math.min(toks.length, y.fin + 14))
            .filter((w, k, arr) => w.t === "w" && !arr.slice(0, k).some((p) => p.raw === "?" || p.raw === "."))
            .slice(0, 9)
            .map((w) => w.raw)
            .join(" ");
          agregar(ctx, {
            tipo: "medidor",
            id: `medidor-${ctx.prefijo}${i}`,
            fin: y.fin - 1,
            modo: "escala",
            titulo: pregunta.toLowerCase() || "escala",
            min: x.m.valor,
            max: y.m.valor,
            unidad: "",
            unidadAntes: false,
            marcas: [],
            factor: 1,
            escala: null,
            provisional: provisionalEn(ctx, y.fin - 1),
          } satisfies EscenaMedidor);
          i = y.fin - 1;
        }
        continue;
      }
      let a = x.m;
      let b = y.m;
      if (x.suelto) a = heredar(a, b);
      if (y.suelto) b = heredar(b, a);
      if (a.familia !== b.familia || valorReal(a) >= valorReal(b)) continue;
      const lo = valorReal(a);
      const hi = valorReal(b);
      const esPct = a.unidad === "%";
      const span = hi - lo;
      const min = esPct ? 0 : Math.max(0, Math.floor(lo - span * 1.2));
      const max = esPct ? 100 : Math.ceil(hi + span * 1.2);
      consumir(ctx, [a.id, b.id]);
      agregar(ctx, {
        tipo: "medidor",
        id: `medidor-${ctx.prefijo}${i}`,
        fin: y.fin - 1,
        modo: "rango",
        titulo: tituloCorto(contextoAntes(toks, i, iniOr)) || tituloCorto(contextoDespues(toks, y.fin)) || "rango",
        min,
        max,
        unidad: b.unidad,
        unidadAntes: b.unidadAntes,
        marcas: [],
        banda: [lo, hi],
        factor: 1,
        escala: null,
        provisional: provisionalEn(ctx, y.fin - 1),
      } satisfies EscenaMedidor);
      i = y.fin - 1;
      continue;
    }

    // «(la meta|el objetivo) era cuatro» con una cifra antes: valor vs. meta
    const meta = frase(toks, i, ["la meta era", "la meta es", "la meta", "el objetivo era", "el objetivo es", "el objetivo", "la idea era", "el techo es"]);
    if (meta) {
      const z = valorEn(ctx, i + meta + (toks[i + meta]?.n === "de" ? 1 : 0), `${ctx.prefijo}meta-${i}`);
      if (!z) continue;
      const previa = [...ctx.items]
        .reverse()
        .find((it): it is ItemMagnitud => it.tipo === "magnitud" && it.pos < i && i - it.pos <= 14 && !usada(ctx, it.id));
      if (!previa) continue;
      let objetivo = z.m;
      if (z.suelto) {
        objetivo = { ...heredar(z.m, previa) };
        // «tres palos y medio, la meta era cuatro» → 4 millones
        if (!z.m.escala && previa.factor > 1) {
          objetivo.escala = previa.escala;
          objetivo.factor = previa.factor;
        }
      } else if (z.m.familia !== previa.familia) continue;
      const v = valorReal(previa);
      const o = valorReal(objetivo);
      if (o <= 0) continue;
      const f = previa.factor;
      consumir(ctx, [previa.id, objetivo.id]);
      const fin = z.fin - 1;
      agregar(ctx, {
        tipo: "medidor",
        id: `medidor-${previa.id}`,
        fin,
        modo: "meta",
        titulo: previa.etiqueta || "avance",
        min: 0,
        max: Math.max(v, o) * 1.15 / f,
        unidad: previa.unidad,
        unidadAntes: previa.unidadAntes,
        marcas: [{ id: previa.id, valor: v / f, etiqueta: `${Math.round((v / o) * 100)} % de la meta`, m: previa }],
        umbral: { valor: o / f, etiqueta: "meta" },
        factor: f,
        escala: previa.escala,
        provisional: provisionalEn(ctx, fin),
      } satisfies EscenaMedidor);
      i = fin;
      continue;
    }

    // «cumplimos el 87 % del objetivo», «estamos al 70 % de capacidad»
    const m = magnitudEn(ctx, i);
    if (m && m.unidad === "%" && !usada(ctx, m.id) && m.hasta !== undefined) {
      const q = m.hasta;
      const deMeta = frase(toks, q, ["de la meta", "del objetivo", "de capacidad", "de la capacidad", "del presupuesto", "de lo previsto", "de lo planeado", "del plan"]);
      if (deMeta) {
        const titulo = toks.slice(q + 1, q + deMeta).map((w) => w.raw).join(" ").replace(/^(la|el) /, "");
        consumir(ctx, [m.id]);
        agregar(ctx, {
          tipo: "medidor",
          id: `medidor-${m.id}`,
          fin: q + deMeta - 1,
          modo: "valor",
          titulo,
          min: 0,
          max: 100,
          unidad: "%",
          unidadAntes: false,
          marcas: [{ id: m.id, valor: m.valor, etiqueta: limpiarSujeto(contextoAntes(toks, i, iniOr)), m }],
          umbral: { valor: 100, etiqueta: titulo },
          factor: 1,
          escala: null,
          provisional: provisionalEn(ctx, q + deMeta - 1),
        } satisfies EscenaMedidor);
        i = q + deMeta - 1;
        continue;
      }
    }

    // «con más de treinta y ocho de fiebre»
    if (t.t === "num" || t.t === "w") {
      const n = leerNumero(toks, i);
      if (n && !n.escala && n.valor >= 34 && n.valor <= 43) {
        let q = n.fin;
        if (toks[q]?.n === "grados" || toks[q]?.n === "°") q++;
        if (toks[q]?.n === "de" && toks[q + 1]?.n === "fiebre") {
          const it = magnitudEn(ctx, i);
          if (it) consumir(ctx, [it.id]);
          const mas = frase(toks, Math.max(0, i - 2), ["mas de"]) === 2;
          agregar(ctx, {
            tipo: "medidor",
            id: `medidor-${ctx.prefijo}fiebre-${i}`,
            fin: q + 1,
            modo: "valor",
            titulo: "temperatura corporal",
            min: 35,
            max: 42,
            unidad: "°",
            unidadAntes: false,
            marcas: [{ id: `${ctx.prefijo}fiebre-${i}`, valor: n.valor, etiqueta: mas ? `más de ${n.valor}°` : `${n.valor}°` }],
            umbral: { valor: 38, etiqueta: "fiebre" },
            zonas: [
              { desde: 36, hasta: 37.5, etiqueta: "normal" },
              { desde: 38, hasta: 42, etiqueta: "fiebre", alerta: true },
            ],
            factor: 1,
            escala: null,
            provisional: provisionalEn(ctx, q + 1),
          } satisfies EscenaMedidor);
          i = q + 1;
          continue;
        }
      }
    }

    // «el pH del limón es dos, el del agua siete»
    if (t.n === "ph") {
      const marcas: MarcaMedidor[] = [];
      let q = i + 1;
      let fin = i;
      let desdeEtq = i + 1;
      while (q < Math.min(toks.length, finOr + 1) && q - fin < 7 && marcas.length < 4) {
        const n = toks[q].t === "w" || toks[q].t === "num" ? leerNumero(toks, q) : null;
        if (n && !n.escala && n.valor >= 0 && n.valor <= 14 && !(toks[q - 1]?.n === "de" && toks[q - 2]?.n === "ph")) {
          const etq = limpiarSujeto(
            toks
              .slice(desdeEtq, q)
              .filter((w) => w.t === "w" && !["es", "de", "del", "tiene", "da", "ph", "anda", "en"].includes(w.n))
              .map((w) => w.raw)
              .join(" "),
          );
          marcas.push({ id: `${ctx.prefijo}ph-${q}`, valor: n.valor, etiqueta: etq || `pH ${n.valor}` });
          fin = n.fin - 1;
          q = n.fin;
          desdeEtq = q;
          continue;
        }
        q++;
      }
      if (!marcas.length) continue;
      agregar(ctx, {
        tipo: "medidor",
        id: `medidor-${ctx.prefijo}ph-${i}`,
        fin,
        modo: "valor",
        titulo: "pH",
        min: 0,
        max: 14,
        unidad: "",
        unidadAntes: false,
        marcas,
        zonas: [
          { desde: 0, hasta: 6.5, etiqueta: "ácido" },
          { desde: 6.5, hasta: 7.5, etiqueta: "neutro" },
          { desde: 7.5, hasta: 14, etiqueta: "básico" },
        ],
        factor: 1,
        escala: null,
        provisional: provisionalEn(ctx, fin),
      } satisfies EscenaMedidor);
      i = fin;
      continue;
    }

    // «a ciento cuarenta pulsaciones»
    if (m && m.familia === "pulso" && !usada(ctx, m.id)) {
      consumir(ctx, [m.id]);
      agregar(ctx, {
        tipo: "medidor",
        id: `medidor-${m.id}`,
        fin: (m.hasta ?? i + 1) - 1,
        modo: "valor",
        titulo: "frecuencia cardíaca",
        min: 40,
        max: 200,
        unidad: "ppm",
        unidadAntes: false,
        marcas: [{ id: m.id, valor: m.valor, etiqueta: m.etiqueta, m }],
        zonas: [
          { desde: 60, hasta: 100, etiqueta: "reposo" },
          { desde: 120, hasta: 160, etiqueta: "aeróbico" },
          { desde: 170, hasta: 200, etiqueta: "máximo", alerta: true },
        ],
        factor: 1,
        escala: null,
        provisional: m.provisional,
      } satisfies EscenaMedidor);
    }
  }
}

// ---------------------------------------------------------------- P-03 Proporción

/** Tasas («inflación del 2,7 %», «3 % mensual»): no son partes de un todo. */
const TASA = /(inflacion|tasa|interes|rinde|rendimiento|crec|anual|mensual|devaluacion|suba|baja|aumento|descuento|iva|impuesto|retencion)/;

function detectarProporcion(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  const pcts = ctx.items.filter((it): it is ItemMagnitud => it.tipo === "magnitud" && it.unidad === "%" && !usada(ctx, it.id));
  if (!pcts.length) return;

  // Composición: partes de un mismo todo en la misma oración (o «el resto»).
  const porOracion = new Map<number, ItemMagnitud[]>();
  for (const m of pcts) {
    const [a] = oracionDe(toks, m.pos);
    porOracion.set(a, [...(porOracion.get(a) ?? []), m]);
  }
  for (const [a, grupo] of porOracion) {
    const [, b] = oracionDe(toks, a);
    let resto: { etiqueta: string; pct: number } | undefined;
    for (let k = a; k < b; k++) {
      if (toks[k].n === "resto" && (toks[k - 1]?.n === "el" || toks[k - 1]?.n === "lo")) {
        let q = k + 1;
        if (["en", "a", "para", "es", "de"].includes(toks[q]?.n ?? "")) q++;
        if (toks[q] && ["el", "la", "los", "las"].includes(toks[q].n)) q++;
        resto = { etiqueta: toks[q]?.t === "w" ? toks[q].raw.toLowerCase() : "resto", pct: 0 };
      }
    }
    const partes = grupo.filter((m) => m.forma !== "de_cada");
    const suma = partes.reduce((s, m) => s + m.valor, 0);
    const cortas = partes.every((m) => (m.etiqueta ?? "").split(" ").length <= 2);
    const esComp =
      partes.length >= 1 &&
      suma <= 100.5 &&
      ((resto && partes.length >= 1) || (partes.length >= 2 && cortas && (suma >= 95 || partes.every((m) => m.forma === "frac"))));
    if (!esComp) continue;
    if (resto) resto.pct = Math.max(0, 100 - suma);
    else if (suma < 99.5) resto = { etiqueta: "resto", pct: 100 - suma };
    consumir(ctx, partes.map((m) => m.id));
    const ult = partes[partes.length - 1];
    agregar(ctx, {
      tipo: "proporcion",
      id: `proporcion-${partes[0].id}`,
      fin: Math.max(ult.pos, resto ? b - 1 : ult.pos),
      modo: "barra",
      partes,
      resto,
      provisional: partes.some((m) => m.provisional),
    } satisfies EscenaProporcion);
  }

  // Sueltos: anillo («el 55 %») o grilla («uno de cada diez»), salvo que estén en una Comparación.
  for (const m of pcts) {
    if (usada(ctx, m.id)) continue;
    const enComparacion = ctx.escenas.some(
      (e) => e.tipo === "comparacion" && (e as EscenaComparacion).magnitudes.some((x) => x.id === m.id),
    );
    if (enComparacion && m.forma !== "de_cada") continue;
    const contexto = normalizar(`${contextoAntes(toks, m.pos, Math.max(0, m.pos - 6), 5)} ${m.etiqueta}`);
    if (m.forma !== "de_cada" && (m.periodo || TASA.test(contexto))) continue;
    if (m.valor <= 0 || m.valor > 100) continue;
    consumir(ctx, [m.id]);
    agregar(ctx, {
      tipo: "proporcion",
      id: `proporcion-${m.id}`,
      fin: m.pos,
      modo: m.forma === "de_cada" ? "grilla" : "anillo",
      partes: [m],
      provisional: m.provisional,
    } satisfies EscenaProporcion);
  }
}

// ---------------------------------------------------------------- P-11 Equivalencia

const ICONOS: [RegExp, Icono][] = [
  [/^(casa|hogar|vivienda|departamento|depto)/, "casa"],
  [/^(persona|gente|habitante|chic|nin|adult|alumn|usuari)/, "persona"],
  [/^(auto|coche|camion)/, "auto"],
  [/^(tierra|planeta|luna)/, "tierra"],
  [/^(cancha|estadio)/, "cancha"],
  [/^(pileta|piscina)/, "pileta"],
  [/^(arbol)/, "arbol"],
  [/^(colectivo|bondi|omnibus|bus)/, "colectivo"],
  [/^(avion|vuelo)/, "avion"],
  [/^(ciudad|capital|caba|provincia|pais)/, "ciudad"],
  [/^(botella|bidon|vaso|taza)/, "botella"],
];
function iconoDe(objeto: string): Icono {
  const n = normalizar(objeto).replace(/^(la|el|los|las) /, "");
  for (const [re, ic] of ICONOS) if (re.test(n)) return ic;
  return "punto";
}

const DISPARA_EQ = ["alcanza para", "alcanzan para", "alcanzaria para", "equivale a", "equivalen a", "es como", "son como", "entran", "caben", "del tamano de", "como"];

function detectarEquivalencia(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let i = 0; i < toks.length; i++) {
    const d = frase(toks, i, DISPARA_EQ);
    if (!d) continue;
    const disparador = toks.slice(i, i + d).map((t) => t.n).join(" ");
    // «como» solo: «…, como cinco veces la Ciudad» (después de una coma y con «veces»).
    if (disparador === "como" && toks[i - 1]?.raw !== ",") continue;
    let q = i + d;
    q += frase(toks, q, ["unos", "unas", "casi", "mas de", "mas o menos"]);
    const n = leerNumero(toks, q, true);
    if (!n) continue;
    let k = n.fin;
    let veces = false;
    if (toks[k]?.n === "veces") {
      veces = true;
      k++;
    }
    if (disparador === "como" && !veces) continue;
    if (toks[k] && ["el", "la", "los", "las"].includes(toks[k].n)) k++;
    const obj = toks[k];
    if (!obj || obj.t !== "w" || obj.n.length < 3 || ["que", "si", "mas", "menos", "de"].includes(obj.n)) continue;
    let objeto = obj.raw;
    let finObj = k + 1;
    // «canchas de fútbol», «granos de arroz», «piletas olímpicas»
    if (toks[k + 1]?.n === "de" && toks[k + 2]?.t === "w" && !esFin(toks[k + 2])) {
      objeto += ` de ${toks[k + 2].raw}`;
      finObj = k + 3;
    } else if (toks[k + 1]?.t === "w" && /(icas?|icos?|ales|ivas?|ivos?)$/.test(toks[k + 1].n)) {
      objeto += ` ${toks[k + 1].raw}`;
      finObj = k + 2;
    }
    const itemN = magnitudEn(ctx, q);
    // El dato que se traduce: la cifra anterior en la oración.
    const [iniOr] = oracionDe(toks, i);
    const original = [...ctx.items]
      .reverse()
      .find((it): it is ItemMagnitud => it.tipo === "magnitud" && it.pos < i && it.pos >= iniOr && !usada(ctx, it.id));
    const nm: ItemMagnitud = itemN
      ? { ...itemN, unidad: veces ? "×" : itemN.unidad }
      : sintetica(ctx, q, { valor: n.valor, decimales: n.decimales, escala: n.escala, factor: n.factor }, `${ctx.prefijo}eq-${q}`);
    consumir(ctx, [...(itemN ? [itemN.id] : []), ...(original ? [original.id] : [])]);
    agregar(ctx, {
      tipo: "equivalencia",
      id: `equivalencia-${ctx.prefijo}${q}`,
      fin: finObj - 1,
      n: { ...nm, etiqueta: veces ? "veces" : "" },
      objeto: objeto.toLowerCase().startsWith("tierra") ? objeto : objeto.toLowerCase(),
      icono: iconoDe(objeto),
      original,
      provisional: provisionalEn(ctx, finObj - 1),
    } satisfies EscenaEquivalencia);
    i = finObj - 1;
  }
}

// ---------------------------------------------------------------- P-14 Lista de cantidades

const FAM_LISTA = /^(masa|volumen|cosa:)/;
function detectarLista(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  const cands = ctx.items.filter(
    (it): it is ItemMagnitud => it.tipo === "magnitud" && !usada(ctx, it.id) && FAM_LISTA.test(it.familia) && !it.eliptico,
  );
  let grupo: ItemMagnitud[] = [];
  const cerrar = () => {
    if (grupo.length >= 2 && new Set(grupo.map((m) => m.familia)).size >= 2) {
      const items = grupo.map((m) => ({ ...m, etiqueta: ingrediente(ctx, m) }));
      consumir(ctx, grupo.map((m) => m.id));
      const ult = grupo[grupo.length - 1];
      agregar(ctx, {
        tipo: "lista",
        id: `lista-${grupo[0].id}`,
        fin: (ult.hasta ?? ult.pos + 1) - 1,
        items,
        provisional: grupo.some((m) => m.provisional),
      } satisfies EscenaLista);
    }
    grupo = [];
  };
  for (const m of cands) {
    const ant = grupo[grupo.length - 1];
    if (ant) {
      // Entre una y otra solo el ingrediente y conectores («, », «y»).
      const desde = ant.hasta ?? ant.pos + 1;
      let ok = m.pos - desde <= 5;
      for (let k = desde; k < m.pos && ok; k++) {
        const t = toks[k];
        if (esFin(t)) ok = false;
        if (t.t === "w" && ["en", "por", "cada", "durante", "que", "para", "con"].includes(t.n)) ok = false;
      }
      let hayNexo = false;
      for (let k = desde; k < m.pos; k++) if (toks[k].raw === "," || toks[k].n === "y" || toks[k].n === "e") hayNexo = true;
      if (!ok || !hayNexo) cerrar();
    }
    grupo.push(m);
  }
  cerrar();
}

function ingrediente(ctx: ContextoDeteccion, m: ItemMagnitud): string {
  if (m.familia.startsWith("cosa:")) return m.unidad;
  const toks = ctx.tokens;
  let k = m.hasta ?? m.pos + 1;
  if (toks[k]?.n === "de") k++;
  return toks[k]?.t === "w" ? toks[k].raw.toLowerCase() : m.etiqueta;
}

// ---------------------------------------------------------------- P-02 Monto

const RONDA = /(levant|ronda|invers|invert|buscamos|pedimos|necesitamos|valuac)/;
function detectarMonto(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let k = 0; k < ctx.escenas.length; k++) {
    const e = ctx.escenas[k];
    if (e.tipo !== "cifra") continue;
    const m = (e as EscenaCifra).magnitud;
    if (!m.familia.startsWith("dinero")) continue;
    // Plazo: «diez lucas por mes durante cinco años».
    let plazo: ItemMagnitud | undefined;
    const j = m.hasta ?? m.pos + 1;
    if (["durante", "por", "en"].includes(toks[j]?.n ?? "")) {
      const p = magnitudEn(ctx, j + 1);
      if (p && p.familia.startsWith("tiempo") && !usada(ctx, p.id)) plazo = p;
    }
    const [iniOr] = oracionDe(toks, m.pos);
    const contexto = toks
      .slice(iniOr, m.pos)
      .map((t) => t.n)
      .join(" ");
    if (plazo) consumir(ctx, [plazo.id]);
    const idx = ctx.escenas.indexOf(e);
    if (idx < 0) continue;
    ctx.escenas[idx] = {
      tipo: "monto",
      id: e.id.replace(/^cifra/, "monto"),
      fin: plazo ? plazo.pos : e.fin,
      magnitud: m,
      plazo,
      ronda: RONDA.test(contexto),
      provisional: m.provisional,
    } satisfies EscenaMonto as EscenaBase;
    usadas(ctx).add(m.id);
  }
}

// ---------------------------------------------------------------- P-13 Ranking

const ORDINALES: Record<string, number> = {
  primero: 1, primera: 1, primer: 1, segundo: 2, segunda: 2, tercero: 3, tercera: 3, tercer: 3, cuarto: 4, cuarta: 4,
  quinto: 5, quinta: 5, sexto: 6, sexta: 6, septimo: 7, septima: 7, octavo: 8, octava: 8, noveno: 9, novena: 9,
  decimo: 10, decima: 10,
};
const VERBO_RANK = /^(termin|qued|sali|salimos|lleg|clasific|esta|estamos|es$|somos|son$|fue$|fuimos|ocup|ubic|figur|rank)/;
const CONTEXTO_RANK = [
  "en el ranking", "del ranking", "en la general", "en la tabla", "en el podio", "en la clasificacion", "del mundo", "del pais",
  "de america", "de latinoamerica", "de la region", "de europa", "del rubro", "de la liga", "en las listas", "por capitalizacion",
  "por facturacion", "por ventas", "por poblacion", "por superficie", "en el mundo", "en el pais", "en ventas", "lugar", "puesto",
  "en el mundial", "en el torneo",
];

function detectarRanking(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    let pos = ORDINALES[t.n] ?? 0;
    let fin = i + 1;
    if (!pos && t.n === "top") {
      const n = leerNumero(toks, i + 1, true);
      if (n && n.valor >= 1 && n.valor <= 10) {
        pos = n.valor;
        fin = n.fin;
      }
    }
    if (!pos) continue;
    const [iniOr, finOr] = oracionDe(toks, i);
    // Discurso: «en primer lugar», «el primero que llegue», «segundo, …» (lista).
    if (toks[i - 1]?.n === "en" && (toks[i + 1]?.n === "lugar" || toks[i + 1]?.n === "termino")) continue;
    if (toks[i + 1]?.n === "que" || toks[i + 1]?.n === "vez") continue;
    if (toks[i + 1]?.raw === "," || esFin(toks[i - 1])) continue;
    // Contexto de posición después (con hasta un sustantivo en el medio: «el octavo país más grande del mundo»).
    let q = fin;
    let sustantivo = "";
    if (toks[q]?.t === "w" && !CONTEXTO_RANK.some((c) => frase(toks, q, [c])) && !["en", "del", "de", "por", "mas"].includes(toks[q].n)) {
      sustantivo = toks[q].raw;
      q++;
    }
    let contexto = "";
    let finCtx = q;
    if (toks[q]?.n === "mas" && toks[q + 1]?.t === "w") {
      // superlativo: «más grande del mundo»
      const sup = frase(toks, q + 2, CONTEXTO_RANK);
      contexto = toks.slice(q, q + 2 + sup).map((w) => w.raw).join(" ");
      finCtx = q + 2 + sup;
      if (!sup) contexto = "";
    } else {
      const c = frase(toks, q, CONTEXTO_RANK);
      if (c) {
        contexto = toks.slice(q, q + c).map((w) => w.raw).join(" ");
        finCtx = q + c;
        // «en el ranking, atrás de…»: suma el complemento corto
      }
    }
    // Verbo de posición antes («terminó», «quedó», «es la»).
    let verbo = -1;
    for (let k = i - 1; k >= Math.max(iniOr, i - 3); k--) if (toks[k].t === "w" && VERBO_RANK.test(toks[k].n)) verbo = k;
    if (!contexto && !(verbo >= 0 && /^(termin|qued|sali|lleg|clasific|ocup)/.test(toks[verbo].n))) continue;
    if (!contexto && sustantivo) continue;
    // Solo con verbo: el ordinal cierra la frase («terminó segundo.»), no «un cuarto de hora».
    if (!contexto && !(toks[fin] && (esFin(toks[fin]) || toks[fin].raw === "," || toks[fin].n === "y"))) continue;
    if (verbo < 0 && t.n !== "top") continue;
    if (toks[i - 1]?.n === "en" && !contexto.startsWith("lugar") && !contexto.startsWith("puesto")) continue;
    // Entidad: nombre propio antes del verbo, o el sujeto.
    let entidad = "";
    for (let k = (verbo >= 0 ? verbo : i) - 1; k >= iniOr; k--) {
      const w = toks[k];
      if (w.t === "w" && w.raw[0] !== w.raw[0].toLowerCase() && !(k === iniOr && ["El", "La", "Los", "Las"].includes(w.raw))) {
        entidad = w.raw;
        if (toks[k - 1]?.t === "w" && toks[k - 1].raw[0] !== toks[k - 1].raw[0].toLowerCase() && k - 1 > iniOr) entidad = `${toks[k - 1].raw} ${entidad}`;
        break;
      }
    }
    if (!entidad && verbo >= 0 && /(mos)$/.test(toks[verbo].n)) entidad = "nosotros";
    // «octavo de 195»
    let total: number | undefined;
    const de = toks.slice(finCtx, Math.min(finOr, finCtx + 4));
    const kDe = de.findIndex((w) => w.n === "de");
    if (kDe >= 0) {
      const n = leerNumero(toks, finCtx + kDe + 1 + (toks[finCtx + kDe + 1]?.n === "los" ? 1 : 0));
      if (n && n.valor > pos && n.valor <= 1000) total = n.valor;
    }
    agregar(ctx, {
      tipo: "ranking",
      id: `ranking-${ctx.prefijo}${i}`,
      fin: finCtx - 1,
      posicion: pos,
      total,
      entidad,
      contexto: [sustantivo, contexto].filter(Boolean).join(" ").toLowerCase(),
      provisional: provisionalEn(ctx, finCtx - 1),
    } satisfies EscenaRanking);
    i = finCtx - 1;
  }
}

// ---------------------------------------------------------------- P-09 Versus

/** Cláusula después de `k` hasta la próxima coma fuerte o fin (≤ 7 palabras). */
function clausula(toks: Tok[], k: number, max = 7): { texto: string; fin: number } {
  const ws: string[] = [];
  let q = k;
  while (q < toks.length && !esFin(toks[q]) && ws.length < max) {
    if (toks[q].t === "p") {
      if (ws.length) break;
      q++;
      continue;
    }
    if (ws.length && ["por", "mientras", "pero"].includes(toks[q].n) && frase(toks, q, ["por el otro", "por otro", "mientras que", "pero"])) break;
    ws.push(toks[q].raw);
    q++;
  }
  return { texto: limpiarSujeto(ws.join(" ")), fin: q };
}

function detectarVersus(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  const pares: [string[], string[], string, string][] = [
    [["por un lado"], ["por el otro lado", "por otro lado", "por el otro", "por otro"], "por un lado", "por el otro"],
    [["la ventaja es", "la ventaja", "las ventajas son", "lo bueno es"], ["la desventaja es", "la desventaja", "las desventajas son", "lo malo es"], "ventaja", "desventaja"],
    [["antes"], ["ahora", "hoy"], "antes", "ahora"],
  ];
  for (const [abre, cierra, tIzq, tDer] of pares) {
    for (let i = 0; i < toks.length; i++) {
      const a = frase(toks, i, abre);
      if (!a) continue;
      // «antes» solo al comienzo de cláusula y con verbo («antes hacíamos…»).
      if (tIzq === "antes" && !(i === 0 || toks[i - 1].t === "p")) continue;
      const izq = clausula(toks, i + a);
      if (!izq.texto) continue;
      // Busca el cierre en ≤ 25 tokens.
      for (let k = izq.fin; k < Math.min(toks.length, izq.fin + 25); k++) {
        const c = frase(toks, k, cierra);
        if (!c) continue;
        if (tDer === "ahora" && !(toks[k - 1]?.t === "p" || toks[k - 1]?.n === "y")) continue;
        const der = clausula(toks, k + c);
        if (!der.texto) break;
        agregar(ctx, {
          tipo: "versus",
          id: `versus-${ctx.prefijo}${i}`,
          fin: der.fin - 1,
          izq: { titulo: tIzq, puntos: [izq.texto] },
          der: { titulo: tDer, puntos: [der.texto] },
          // Pieza ruidosa: se confirma solo con el final.
          provisional: provisionalEn(ctx, der.fin - 1),
        } satisfies EscenaVersus);
        i = der.fin - 1;
        break;
      }
    }
  }
  // «A versus B», «A vs. B»
  for (let i = 1; i < toks.length - 1; i++) {
    if (toks[i].n !== "versus" && toks[i].n !== "vs" && toks[i].n !== "contra") continue;
    if (toks[i].n === "contra" && !(toks[i - 1]?.t === "w" && toks[i - 1].raw[0] !== toks[i - 1].raw[0].toLowerCase())) continue;
    const [iniOr] = oracionDe(toks, i);
    const izq = limpiarSujeto(palabras(toks, Math.max(iniOr, i - 3), i, 3));
    const der = clausula(toks, i + 1, 3);
    if (!izq || !der.texto) continue;
    agregar(ctx, {
      tipo: "versus",
      id: `versus-${ctx.prefijo}v${i}`,
      fin: der.fin - 1,
      izq: { titulo: izq, puntos: [] },
      der: { titulo: der.texto, puntos: [] },
      provisional: provisionalEn(ctx, der.fin - 1),
    } satisfies EscenaVersus);
  }
}

// ---------------------------------------------------------------- P-07 Pasos anunciados

/** «Son tres etapas: diagnóstico, tratamiento y seguimiento.» */
function detectarPasosAnunciados(ctx: ContextoDeteccion): void {
  const toks = ctx.tokens;
  for (let i = 0; i < toks.length; i++) {
    const n = leerNumero(toks, i);
    if (!n || n.escala || n.valor < 2 || n.valor > 9) continue;
    if (!/^(etapas|pasos|fases|partes|pilares|momentos|niveles|claves|ejes)$/.test(toks[n.fin]?.n ?? "")) continue;
    let q = n.fin + 1;
    while (q < toks.length && q - n.fin < 5 && toks[q].raw !== ":") q++;
    if (toks[q]?.raw !== ":") continue;
    const pasos: Paso[] = [];
    let actual: string[] = [];
    let ini = q + 1;
    const fin = oracionDe(toks, q + 1)[1];
    const push = (pos: number) => {
      const texto = limpiarSujeto(actual.join(" "));
      if (texto) pasos.push({ id: `${ctx.prefijo}anun-${i}-${pasos.length}`, pos, texto, magnitudes: [] });
      actual = [];
    };
    for (let k = q + 1; k < fin; k++) {
      const t = toks[k];
      if (t.raw === "," || (t.n === "y" && actual.length) || t.n === "e") {
        push(k - 1);
        ini = k + 1;
        continue;
      }
      if (t.t === "w") actual.push(t.raw);
      if (actual.length > 4) break;
    }
    push(fin - 1);
    void ini;
    if (pasos.length < 2) continue;
    agregar(ctx, {
      tipo: "pasos",
      id: `pasos-${pasos[0].id}`,
      fin: pasos[pasos.length - 1].pos,
      pasos,
    } satisfies EscenaPasos);
    i = fin;
  }
}

// ---------------------------------------------------------------- registro (orden = arbitraje)

let registrado = false;
export function registrarDetectoresCatalogo(): void {
  if (registrado) return;
  registrado = true;
  registrarDetector(detectarEmbudo);
  registrarDetector(detectarMercado);
  registrarDetector(detectarVariacion);
  registrarDetector(detectarSerieAnual);
  registrarDetector(detectarMedidor);
  registrarDetector(detectarProporcion);
  registrarDetector(detectarEquivalencia);
  registrarDetector(detectarLista);
  registrarDetector(detectarMonto);
  registrarDetector(detectarRanking);
  registrarDetector(detectarVersus);
  registrarDetector(detectarPasosAnunciados);
}
registrarDetectoresCatalogo();

export const _internos = { tono, iconoDe };
void nSint;
