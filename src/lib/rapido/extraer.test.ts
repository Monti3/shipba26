/**
 * Tests del carril rápido con las frases de docs/taxonomia-charlas.md
 * (§2-3 frases por temática, §4 normalizador, §4.4 contraejemplos).
 */
import { describe, expect, test } from "vitest";
import { extraer, leerNumero, tokenizar, type EscenaBase, type ItemMagnitud } from "./extraer";
import "./detectores";
import type {
  EscenaEmbudo,
  EscenaEquivalencia,
  EscenaLista,
  EscenaMedidor,
  EscenaMercado,
  EscenaMonto,
  EscenaProporcion,
  EscenaRanking,
  EscenaSerie,
  EscenaVariacion,
  EscenaVersus,
} from "./detectores";

const foco = <E extends EscenaBase = EscenaBase>(texto: string) => extraer(texto).foco as E | null;
const mags = (texto: string) => extraer(texto).items.filter((i): i is ItemMagnitud => i.tipo === "magnitud");
const num = (texto: string) => {
  const n = leerNumero(tokenizar(texto), 0, true);
  return n ? n.valor * n.factor : null;
};

// ---------------------------------------------------------------- §4.1 normalizador

describe("normalizador es-AR · números hablados", () => {
  test.each([
    ["ciento sesenta", 160],
    ["mil quinientos", 1500],
    ["dos mil veintidós", 2022],
    ["treinta y cinco", 35],
    ["doscientos cincuenta y siete", 257],
    ["mil ochocientos diez", 1810],
    ["un millón y medio", 1.5e6],
    ["tres palos y medio", 3.5e6],
    ["mil millones", 1e9],
    ["setenta mil millones", 7e10],
    ["veinte mil millones", 2e10],
    ["dos coma cinco", 2.5],
    ["noventa y nueve coma nueve", 99.9],
    ["nueve coma cincuenta y ocho", 9.58],
    ["uno coma seis uno ocho", 1.618],
    ["2,5 millones", 2.5e6],
    ["1.500", 1500],
    ["medio millón", 5e5],
    ["diez lucas", 1e4],
    ["dos gambas", 200],
    ["una docena", 12],
    ["media docena", 6],
    ["cien mil", 1e5],
  ])("«%s» = %d", (texto, valor) => {
    expect(num(texto)).toBeCloseTo(valor, 6);
  });

  test("«seis uno» no suma: son dos números", () => {
    expect(num("seis uno")).toBe(6);
  });

  test("«billón» es 1e12 (no el billion inglés)", () => {
    expect(num("un billón")).toBe(1e12);
  });
});

describe("normalizador · unidades, moneda y jerga", () => {
  test("lucas = miles de pesos; lucas verdes = dólares", () => {
    expect(mags("Son diez lucas.")[0]).toMatchObject({ valor: 10, escala: "mil", unidad: "$" });
    expect(mags("Son diez lucas verdes.")[0]).toMatchObject({ unidad: "US$" });
  });
  test("palos sin moneda heredan la moneda dicha antes", () => {
    const m = mags("El mercado es de veinte mil millones de dólares y el nicho de quinientos palos.");
    expect(m[1]).toMatchObject({ valor: 500, escala: "millones", unidad: "US$" });
  });
  test("cuarenta mangos = pesos", () => {
    expect(mags("Sale cuarenta mangos.")[0]).toMatchObject({ valor: 40, unidad: "$" });
  });
  test("período: por mes, mes a mes, por hora", () => {
    expect(mags("Diez lucas por mes.")[0].periodo).toBe("mes");
    expect(mags("Crecemos un quince por ciento mes a mes.")[0].periodo).toBe("mes");
    expect(mags("El saque fue a doscientos veinte kilómetros por hora.")[0].unidad).toBe("km/h");
    expect(mags("La luz va a trescientos mil kilómetros por segundo.")[0].unidad).toBe("km/s");
  });
  test("«un grado y medio», «tres horas y cuarto»", () => {
    expect(mags("Estamos un grado y medio arriba.")[0]).toMatchObject({ valor: 1.5, unidad: "°" });
    expect(mags("Dura tres horas y cuarto.")[0]).toMatchObject({ valor: 3.25, unidad: "h" });
  });
  test("palabra-número + sustantivo contable", () => {
    expect(mags("Tenemos ciento veinte camiones.")[0]).toMatchObject({ valor: 120, unidad: "camiones" });
  });
});

describe("normalizador · fracciones, «uno de cada», años y marcadores", () => {
  test("«uno de cada cuatro», «casi nueve de cada diez veces»", () => {
    expect(mags("Uno de cada cuatro chicos.")[0]).toMatchObject({ valor: 25, forma: "de_cada", de: 4 });
    expect(mags("Acierta casi nueve de cada diez veces.")[0]).toMatchObject({ valor: 90, aprox: true });
  });
  test("«la mitad de», «tres cuartos de», «un cuarto en bonos»", () => {
    expect(mags("La mitad de los alumnos.")[0]).toMatchObject({ valor: 50, forma: "frac" });
    expect(mags("Tres cuartos de la población.")[0]).toMatchObject({ valor: 75 });
    expect(mags("Un cuarto en bonos.")[0]).toMatchObject({ valor: 25, etiqueta: "bonos" });
  });
  test("años de dos cifras: «en el ochenta y seis», «en el veintidós»", () => {
    const a = extraer("Salió campeón en el setenta y ocho, en el ochenta y seis y en el dos mil veintidós.").items;
    expect(a.filter((i) => i.tipo === "anio").map((i) => (i.tipo === "anio" ? i.anio : 0))).toEqual([1978, 1986, 2022]);
  });
  test("«del treinta y nueve al cuarenta y cinco» son años; «del treinta al diez por ciento» no", () => {
    const a = extraer("La guerra fue del treinta y nueve al cuarenta y cinco.").items.filter((i) => i.tipo === "anio");
    expect(a.map((i) => (i.tipo === "anio" ? i.anio : 0))).toEqual([1939, 1945]);
    expect(extraer("La rotación bajó del treinta al diez por ciento.").items.some((i) => i.tipo === "anio")).toBe(false);
  });
  test("aproximación: casi, unos, y pico, largas", () => {
    expect(mags("Casi cuatrocientos mil kilómetros.")[0].aprox).toBe(true);
    expect(mags("Son dos horas largas.")[0].aprox).toBe(true);
    expect(mags("Treinta y pico grados.")[0].aprox).toBe(true);
  });
  test("corrección: «a 120, perdón, 160 grados» deja 160", () => {
    const m = mags("Se cocina a 120 grados, perdón, 160 grados.");
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ valor: 160, corrigeA: 120 });
  });
  test("elipsis: «el A un tres por ciento y el B un cinco»", () => {
    const m = mags("El A tuvo un tres por ciento de conversión y el B un cinco.");
    expect(m.map((x) => [x.valor, x.unidad, x.etiqueta])).toEqual([
      [3, "%", "A"],
      [5, "%", "B"],
    ]);
  });
});

// ---------------------------------------------------------------- etiquetas

describe("etiquetas limpias", () => {
  test("«el 62 por ciento de los clientes vuelve» → «clientes que vuelven»", () => {
    const m = mags("Facturamos casi 2,5 millones de dólares, el 35% viene de afuera y el 62 por ciento de los clientes vuelve.");
    expect(m[2].etiqueta).toBe("clientes que vuelven");
    expect(m[1].etiqueta).toBe("viene de afuera");
  });
  test("«del tráfico viene del celular»", () => {
    expect(mags("El setenta por ciento del tráfico viene del celular.")[0].etiqueta).toBe("tráfico que viene del celular");
  });
  test("«uno de cada diez adultos tiene diabetes»", () => {
    expect(mags("Uno de cada diez adultos tiene diabetes.")[0].etiqueta).toBe("adultos que tienen diabetes");
  });
});

// ---------------------------------------------------------------- piezas (frases de §2-3)

describe("P-04 Variación", () => {
  test("«Bajamos la latencia de doscientos milisegundos a menos de cincuenta.»", () => {
    const e = foco<EscenaVariacion>("Bajamos la latencia de doscientos milisegundos a menos de cincuenta.")!;
    expect(e.tipo).toBe("variacion");
    expect(e.modo).toBe("valores");
    expect([e.desde!.valor, e.hasta!.valor, e.hasta!.unidad, e.hasta!.aprox]).toEqual([200, 50, "ms", true]);
    expect(e.sube).toBe(false);
    expect(e.tono).toBe("mejora");
    expect(e.sujeto).toBe("latencia");
  });
  test("«Bitcoin pasó de veinte mil a cien mil dólares.» (el primero hereda la moneda)", () => {
    const e = foco<EscenaVariacion>("Bitcoin pasó de veinte mil a cien mil dólares.")!;
    expect([e.desde!.valor * e.desde!.factor, e.desde!.unidad, e.hasta!.valor * e.hasta!.factor]).toEqual([20000, "US$", 100000]);
    expect(e.sujeto).toBe("Bitcoin");
  });
  test("«El dólar pasó de mil a mil cuatrocientos en un año.»", () => {
    const e = foco<EscenaVariacion>("El dólar pasó de mil a mil cuatrocientos en un año.")!;
    expect([e.desde!.valor, e.hasta!.valor, e.periodo]).toEqual([1000, 1400, "en un año"]);
  });
  test("«La rotación bajó del treinta al diez por ciento.»", () => {
    const e = foco<EscenaVariacion>("La rotación bajó del treinta al diez por ciento.")!;
    expect([e.desde!.valor, e.hasta!.valor, e.hasta!.unidad, e.tono]).toEqual([30, 10, "%", "mejora"]);
  });
  test("«Bajamos los defectos del cinco al uno por ciento.»", () => {
    const e = foco<EscenaVariacion>("Bajamos los defectos del cinco al uno por ciento.")!;
    expect([e.desde!.valor, e.hasta!.valor]).toEqual([5, 1]);
  });
  test("«Pasamos de cinco mil a cincuenta mil seguidores en seis meses.»", () => {
    const e = foco<EscenaVariacion>("Pasamos de cinco mil a cincuenta mil seguidores en seis meses.")!;
    expect([e.desde!.valor, e.hasta!.valor, e.hasta!.unidad, e.periodo]).toEqual([5000, 50000, "seguidores", "en seis meses"]);
  });
  test.each([
    ["Crecemos un quince por ciento mes a mes.", true, 15],
    ["Se cayó un treinta por ciento en una semana.", false, 30],
    ["El flete subió un cuarenta por ciento.", true, 40],
    ["Bajé ocho kilos en cuatro meses.", false, 8],
  ])("delta: «%s»", (texto, sube, valor) => {
    const e = foco<EscenaVariacion>(texto)!;
    expect(e.modo).toBe("delta");
    expect(e.sube).toBe(sube);
    expect(e.delta!.valor).toBe(valor);
  });
  test.each([
    ["Es diez veces más barato que hace un año.", 0.1, "hace un año"],
    ["Brasil crece el doble que nosotros.", 2, "nosotros"],
    ["El norte vendió el doble que el sur.", 2, "sur"],
    ["Vaca Muerta producía la mitad hace cinco años.", 0.5, "hace cinco años"],
  ])("factor: «%s»", (texto, factor, referencia) => {
    const e = foco<EscenaVariacion>(texto)!;
    expect(e.modo).toBe("factor");
    expect(e.factor).toBeCloseTo(factor);
    expect(e.referencia).toBe(referencia);
  });
  test("«de diez a doce horas» sin verbo de cambio no es Variación (es Rango)", () => {
    expect(foco("Trabajamos de diez a doce horas.")?.tipo).toBe("medidor");
  });
});

describe("P-12 Serie", () => {
  test("variación + tercer punto", () => {
    const e = foco<EscenaSerie>("Pasamos de diez a cuarenta clientes, y este año llegamos a cien.")!;
    expect(e.tipo).toBe("serie");
    expect(e.puntos.map((p) => p.m.valor)).toEqual([10, 40, 100]);
  });
  test("«en el veintidós cien, en el veintitrés trescientos y este año mil»", () => {
    const e = foco<EscenaSerie>("En el veintidós vendimos cien, en el veintitrés trescientos y este año mil.")!;
    expect(e.tipo).toBe("serie");
    expect(e.puntos.map((p) => [p.t, p.m.valor])).toEqual([
      ["2022", 100],
      ["2023", 300],
      ["este año", 1000],
    ]);
  });
});

describe("P-03 Proporción", () => {
  test("anillo: «Esto corre en noventa y nueve coma nueve por ciento del tiempo.»", () => {
    const e = foco<EscenaProporcion>("Esto corre en noventa y nueve coma nueve por ciento del tiempo.")!;
    expect([e.tipo, e.modo, e.partes[0].valor]).toEqual(["proporcion", "anillo", 99.9]);
  });
  test("grilla: «Casi cuatro de cada diez chicos están bajo la línea de pobreza.»", () => {
    const e = foco<EscenaProporcion>("Casi cuatro de cada diez chicos están bajo la línea de pobreza.")!;
    expect([e.modo, e.partes[0].valor, e.partes[0].de, e.partes[0].aprox]).toEqual(["grilla", 40, 10, true]);
  });
  test("barra con «el resto»: «Un cuarto en bonos, la mitad en acciones y el resto en efectivo.»", () => {
    const e = foco<EscenaProporcion>("Un cuarto en bonos, la mitad en acciones y el resto en efectivo.")!;
    expect(e.modo).toBe("barra");
    expect(e.partes.map((p) => [p.etiqueta, p.valor])).toEqual([
      ["bonos", 25],
      ["acciones", 50],
    ]);
    expect(e.resto).toEqual({ etiqueta: "efectivo", pct: 25 });
  });
  test("composición: «La remera es ochenta por ciento algodón y veinte poliéster.»", () => {
    const e = foco<EscenaProporcion>("La remera es ochenta por ciento algodón y veinte poliéster.")!;
    expect(e.partes.map((p) => [p.etiqueta, p.valor])).toEqual([
      ["algodón", 80],
      ["poliéster", 20],
    ]);
  });
  test("«casi un cuarto de las emisiones»", () => {
    const e = foco<EscenaProporcion>("El transporte es casi un cuarto de las emisiones.")!;
    expect([e.modo, e.partes[0].valor, e.partes[0].aprox, e.partes[0].etiqueta]).toEqual(["anillo", 25, true, "emisiones"]);
  });
  test("una tasa no es una parte: «La inflación de octubre fue de dos coma siete por ciento.»", () => {
    expect(foco("La inflación de octubre fue de dos coma siete por ciento.")?.tipo).toBe("cifra");
  });
  test("dos % sueltos siguen siendo Comparación (pitch)", () => {
    const e = foco("Facturamos casi 2,5 millones de dólares, el 35% viene de afuera y el 62 por ciento de los clientes vuelve.");
    expect(e?.tipo).toBe("comparacion");
  });
});

describe("P-02 Monto", () => {
  test("«Estamos levantando medio millón de dólares.» → ronda", () => {
    const e = foco<EscenaMonto>("Estamos levantando medio millón de dólares.")!;
    expect([e.tipo, e.magnitud.valor * e.magnitud.factor, e.magnitud.unidad, e.ronda]).toEqual(["monto", 5e5, "US$", true]);
  });
  test("«Si ponés diez lucas por mes durante cinco años» → período y plazo", () => {
    const e = foco<EscenaMonto>("Si ponés diez lucas por mes durante cinco años.")!;
    expect([e.magnitud.periodo, e.plazo?.valor, e.plazo?.unidad]).toEqual(["mes", 5, "años"]);
  });
  test("«La tonelada está a trescientos dólares.»", () => {
    expect(foco<EscenaMonto>("La tonelada está a trescientos dólares.")!.magnitud).toMatchObject({ valor: 300, unidad: "US$" });
  });
});

describe("P-16 Mercado · P-15 Embudo", () => {
  test("«El mercado es de veinte mil millones de dólares, y nosotros apuntamos a un nicho de quinientos palos.»", () => {
    const e = foco<EscenaMercado>("El mercado es de veinte mil millones de dólares, y nosotros apuntamos a un nicho de quinientos palos.")!;
    expect(e.tipo).toBe("mercado");
    expect(e.niveles.map((n) => [n.sigla, n.m.valor * n.m.factor])).toEqual([
      ["TAM", 2e10],
      ["SAM", 5e8],
    ]);
  });
  test("siglas dichas: «El TAM es de 50 mil millones de dólares, el SAM de 5 mil millones y el SOM de 200 millones.»", () => {
    const e = foco<EscenaMercado>("El TAM es de 50 mil millones de dólares, el SAM de 5 mil millones de dólares y el SOM de 200 millones de dólares.")!;
    expect(e.niveles.map((n) => n.sigla)).toEqual(["TAM", "SAM", "SOM"]);
  });
  test("«Mercado Libre» no es un mercado", () => {
    expect(foco("Mercado Libre factura diez mil millones de dólares.")?.tipo).toBe("monto");
  });
  test("«De mil personas que entran, cien se registran y diez terminan pagando.»", () => {
    const e = foco<EscenaEmbudo>("De mil personas que entran, cien se registran y diez terminan pagando.")!;
    expect(e.tipo).toBe("embudo");
    expect(e.etapas.map((s) => [s.m.valor, s.etiqueta])).toEqual([
      [1000, "entran"],
      [100, "se registran"],
      [10, "terminan pagando"],
    ]);
  });
});

describe("P-10 Medidor / rango", () => {
  test("rango: «entre veinte y treinta grados»", () => {
    const e = foco<EscenaMedidor>("La temperatura va a estar entre veinte y treinta grados.")!;
    expect([e.modo, e.banda, e.unidad, e.titulo]).toEqual(["rango", [20, 30], "°", "temperatura"]);
  });
  test("meta: «Facturamos tres palos y medio, la meta era cuatro.»", () => {
    const e = foco<EscenaMedidor>("Facturamos tres palos y medio, la meta era cuatro.")!;
    expect([e.modo, e.marcas[0].valor, e.umbral?.valor, e.escala]).toEqual(["meta", 3.5, 4, "millones"]);
  });
  test("«Cumplimos el ochenta y siete por ciento del objetivo.»", () => {
    const e = foco<EscenaMedidor>("Cumplimos el ochenta y siete por ciento del objetivo.")!;
    expect([e.tipo, e.marcas[0].valor, e.max]).toEqual(["medidor", 87, 100]);
  });
  test("«Con más de treinta y ocho de fiebre, consultá.»", () => {
    const e = foco<EscenaMedidor>("Con más de treinta y ocho de fiebre, consultá.")!;
    expect([e.titulo, e.marcas[0].valor, e.umbral?.valor]).toEqual(["temperatura corporal", 38, 38]);
  });
  test("«El pH del limón es dos, el del agua siete.»", () => {
    const e = foco<EscenaMedidor>("El pH del limón es dos, el del agua siete.")!;
    expect(e.marcas.map((m) => [m.etiqueta, m.valor])).toEqual([
      ["limón", 2],
      ["agua", 7],
    ]);
  });
  test("«Del uno al diez, ¿cuánto estrés sentís hoy?» → escala", () => {
    const e = foco<EscenaMedidor>("Del uno al diez, ¿cuánto estrés sentís hoy?")!;
    expect([e.modo, e.min, e.max]).toEqual(["escala", 1, 10]);
  });
  test("«Corré a ciento cuarenta pulsaciones, no más.»", () => {
    expect(foco<EscenaMedidor>("Corré a ciento cuarenta pulsaciones, no más.")!.marcas[0].valor).toBe(140);
  });
});

describe("P-11 Equivalencia · P-14 Lista · P-13 Ranking · P-09 Versus · Pasos anunciados", () => {
  test("«El parque eólico tiene cien megavatios, alcanza para cien mil casas.»", () => {
    const e = foco<EscenaEquivalencia>("El parque eólico tiene cien megavatios, alcanza para cien mil casas.")!;
    expect([e.tipo, e.n.valor, e.objeto, e.icono, e.original?.unidad]).toEqual(["equivalencia", 100000, "casas", "casa", "MW"]);
  });
  test("«Júpiter es tan grande que entran mil trescientas Tierras.»", () => {
    const e = foco<EscenaEquivalencia>("Júpiter es tan grande que entran mil trescientas Tierras.")!;
    expect([e.n.valor, e.icono]).toEqual([1300, "tierra"]);
  });
  test("«cien mil hectáreas, como cinco veces la Ciudad»", () => {
    const e = foco<EscenaEquivalencia>("Se quemaron cien mil hectáreas, como cinco veces la Ciudad.")!;
    expect([e.n.valor, e.objeto, e.icono]).toEqual([5, "ciudad", "ciudad"]);
  });
  test("«Doscientos gramos de harina, tres huevos y una taza de leche.»", () => {
    const e = foco<EscenaLista>("Doscientos gramos de harina, tres huevos y una taza de leche.")!;
    expect(e.items.map((m) => [m.valor, m.etiqueta])).toEqual([
      [200, "harina"],
      [3, "huevos"],
      [1, "leche"],
    ]);
  });
  test.each([
    ["Quedó tercero en el ranking, atrás de los dos grandes.", 3, ""],
    ["Terminó segundo en la general.", 2, ""],
    ["Argentina es el octavo país más grande del mundo.", 8, "Argentina"],
    ["Ethereum es la segunda por capitalización.", 2, "Ethereum"],
  ])("ranking: «%s»", (texto, pos, entidad) => {
    const e = foco<EscenaRanking>(texto)!;
    expect([e.tipo, e.posicion, e.entidad]).toEqual(["ranking", pos, entidad]);
  });
  test("versus: «Por un lado es más rápido, por el otro sale más caro.»", () => {
    const e = foco<EscenaVersus>("Por un lado es más rápido, por el otro sale más caro.")!;
    expect([e.izq.puntos[0], e.der.puntos[0]]).toEqual(["más rápido", "sale más caro"]);
  });
  test("«Son tres etapas: diagnóstico, tratamiento y seguimiento.»", () => {
    const e = foco("Son tres etapas: diagnóstico, tratamiento y seguimiento.") as EscenaBase & { pasos: { texto: string }[] };
    expect(e.pasos.map((p) => p.texto)).toEqual(["diagnóstico", "tratamiento", "seguimiento"]);
  });
});

describe("núcleo intacto", () => {
  test("globo, línea, pasos y comparación siguen igual", () => {
    expect(foco("Soy Facundo, trabajé en Francia, Corea y Estados Unidos.")?.tipo).toBe("globo");
    expect(foco("La empresa nació en 2015, en 2018 lanzamos la app y en 2024 salimos a bolsa.")?.tipo).toBe("linea");
    expect(foco("Primero leen, después discuten y al final escriben.")?.tipo).toBe("pasos");
    expect(foco("Dormimos en promedio seis horas, y deberíamos dormir ocho.")?.tipo).toBe("comparacion");
  });
  test("no mezcla unidades distintas en una comparación (8 h ≠ 7 días)", () => {
    expect(extraer("Tomás quinientos miligramos cada ocho horas, durante siete días.").escenas.some((e) => e.tipo === "comparacion")).toBe(false);
  });
  test("borrador en el parcial, confirmado en el final", () => {
    const t = "Bajamos la latencia de doscientos milisegundos a menos de cincuenta";
    const parcial = extraer(t, { desdeParcial: 0 }).foco as EscenaVariacion;
    const final = extraer(t).foco as EscenaVariacion;
    expect(parcial.provisional).toBe(true);
    expect(final.provisional).toBe(false);
    expect(parcial.id).toBe(final.id);
  });
});

// ---------------------------------------------------------------- §4.4 contraejemplos

describe("contraejemplos: no dibujan nada", () => {
  test.each([
    "Uno de los temas que quiero tocar hoy es la confianza.",
    "Una vez me pasó algo parecido.",
    "Por un lado quiero agradecerles.",
    "Primero que nada, gracias por venir.",
    "En segundo lugar quiero decir algo.",
    "Mil veces te lo dije.",
    "En dos minutos termino.",
    "Dame un segundo.",
    "Uno nunca sabe.",
    "El artículo catorce bis de la Constitución.",
    "Tomá la ruta nueve y después el colectivo sesenta.",
    "Tengo un iPhone quince y Windows once.",
    "Son miles de litros de agua.",
    "Había un montón de gente, cientos de personas.",
    "A las nueve nos vemos.",
    "Estoy cien por ciento seguro.",
    "No son treinta, son muchos menos.",
    "Si fueran cien personas sería otra cosa.",
    "Imaginate un millón de usuarios.",
    "De lunes a viernes trabajamos.",
    "Es como que no sé, viste.",
    "Mercado Libre es una gran empresa.",
    "El primero que llegue gana.",
    "Igual no importa, por eso lo digo.",
    "Las dos opciones son buenas.",
    "Tengo tres cosas para contarles.",
    "No vale un peso.",
    "Hace un rato hablamos de eso.",
    "Es la segunda vez que vengo.",
    "Antes de empezar, una aclaración.",
    "La mitad del camino ya está hecha.",
    "Llegué en un cuarto de hora.",
    "Del cero al cien, todo bien.",
    "Lo hago en un minuto.",
    "Cincuenta y cincuenta, depende.",
  ])("«%s»", (texto) => {
    expect(extraer(texto).escenas.map((e) => e.tipo)).toEqual([]);
  });
});

describe("nombres con número no son cantidades", () => {
  test("«impresora 3D», «2D», «4K», «5G» no dibujan cifras", () => {
    for (const t of [
      "Les quiero contar cómo funciona una impresora 3D.",
      "Las impresoras 3D de filamento usan plástico.",
      "Pasamos de un plano 2D a una pieza.",
      "Grabamos en 4K y lo subimos por 5G.",
    ]) {
      expect(extraer(t).items.filter((i) => i.tipo === "magnitud")).toEqual([]);
    }
  });
  test("las cantidades de siempre siguen saliendo", () => {
    expect(extraer("Le ponés 5 gramos de sal y 200 grados.").items.some((i) => i.tipo === "magnitud")).toBe(true);
  });
});
