import { describe, expect, it } from "vitest";
import { segmento } from "../pruebas/fabricas";
import { contadoresVacios, estadistica, percentil, resumirCorrida, type MedicionLectura } from "./diagnostico";
import {
  ensayoInicial,
  fuenteOcupada,
  reducirEnsayo,
  registroDe,
  RegistroEnsayoSchema,
  type EfectoEnsayo,
  type EstadoEnsayo,
  type EventoEnsayo,
} from "./ensayo";
import { camposDecidir, juegoDelDirector, modoMotorDesde, politicaDe, rutaCalentar, usaEscena } from "./motor";
import { POLITICA_ESTUDIO, POLITICA_LEGADA, POLITICA_V2 } from "./politica";
import { cierraIdea, clasificarTransicion, liberaMundo } from "./transicion";

/** Pasa eventos por el reductor y junta los efectos. */
function correr(eventos: EventoEnsayo[], desde: EstadoEnsayo = ensayoInicial("s")) {
  let e = desde;
  const efectos: EfectoEnsayo[] = [];
  for (const ev of eventos) {
    const r = reducirEnsayo(e, ev);
    if (Array.isArray(r)) {
      e = r[0];
      efectos.push(...r[1]);
    } else e = r as EstadoEnsayo;
  }
  return { e, efectos };
}
const entregados = (efs: EfectoEnsayo[]) => efs.filter((f) => f.tipo === "entregar").map((f) => (f.tipo === "entregar" ? f.final.text : ""));

describe("modo del motor: una sola decisión", () => {
  it("lee la URL: v2 manda sobre escena; sin parámetros es V1", () => {
    expect(modoMotorDesde("")).toBe("v1");
    expect(modoMotorDesde("?escena=1")).toBe("escena");
    expect(modoMotorDesde("?motor=v2")).toBe("v2");
    expect(modoMotorDesde("?motor=v2&escena=1")).toBe("v2");
    expect(modoMotorDesde("?motor=v3")).toBe("v1");
    expect(modoMotorDesde(new URLSearchParams("motor=V2"))).toBe("v1");
  });

  it("V1 no envía capacidad visual ni cambia el pedido, el calentamiento ni la política", () => {
    expect(usaEscena("v1")).toBe(false);
    expect(camposDecidir("v1")).toEqual({});
    expect(camposDecidir("escena")).toEqual({});
    expect(camposDecidir("v2")).toEqual({ motor: "v2" });
    expect(rutaCalentar("v1")).toBe("/api/calentar");
    expect(rutaCalentar("escena")).toBe("/api/calentar?escena=1");
    expect(rutaCalentar("v2")).toBe("/api/calentar?motor=v2");
    expect(politicaDe("v1")).toBe(POLITICA_ESTUDIO);
    expect(politicaDe("escena")).toBe(POLITICA_LEGADA);
    expect(politicaDe("v2")).toBe(POLITICA_V2);
  });

  it("el servidor solo usa el juego V2 si además llega la foto del mundo", () => {
    expect(juegoDelDirector({})).toBe("clasico");
    expect(juegoDelDirector({ motor: "v2" })).toBe("clasico");
    expect(juegoDelDirector({ escena: {} })).toBe("visual");
    expect(juegoDelDirector({ escena: {}, motor: "v2" })).toBe("v2");
  });
});

describe("transición editorial", () => {
  const previa = { tema: "Chip", creadaEnMs: 0, ampliaciones: 0 };
  it("seguir y ampliar continúan; una paginación no cierra la idea", () => {
    expect(clasificarTransicion({ efecto: "ampliada", previa, lectura: { tema: "Chip" }, tMs: 99_000 })).toBe("continua");
    const pagina = clasificarTransicion({ efecto: "nueva", previa, lectura: { tema: "Chip" }, tMs: 25_000, politica: POLITICA_V2 });
    expect(pagina).toBe("pagina");
    expect(cierraIdea(pagina)).toBe(false);
    expect(liberaMundo(pagina)).toBe(false);
  });

  it("slide completa a los 25 s, o a los 14 s con dos ampliaciones", () => {
    const base = { efecto: "nueva" as const, lectura: { tema: "Chip" }, politica: POLITICA_V2 };
    expect(clasificarTransicion({ ...base, previa, tMs: 24_000 })).toBe("idea");
    expect(clasificarTransicion({ ...base, previa: { ...previa, ampliaciones: 2 }, tMs: 14_000 })).toBe("pagina");
    expect(clasificarTransicion({ ...base, previa: { ...previa, ampliaciones: 1 }, tMs: 14_000 })).toBe("idea");
    // V1 nunca pagina por tiempo.
    expect(clasificarTransicion({ ...base, politica: POLITICA_LEGADA, previa, tMs: 99_000 })).toBe("idea");
  });

  it("otro tema es un cambio de tema aunque el director diga «pagina»", () => {
    const t = clasificarTransicion({ efecto: "nueva", previa, lectura: { tema: "Finanzas", cambio: "pagina" }, tMs: 30_000, politica: POLITICA_V2 });
    expect(t).toBe("tema");
    expect(cierraIdea(t) && liberaMundo(t)).toBe(true);
    expect(clasificarTransicion({ efecto: "nueva", previa, lectura: { tema: "chíp" }, tMs: 1000 })).toBe("idea");
    expect(clasificarTransicion({ efecto: "nueva", previa, lectura: { tema: "Chip", cambio: "pagina" }, tMs: 1000 })).toBe("pagina");
  });
});

describe("sesión de ensayo", () => {
  it("una sola fuente a la vez; las otras quedan deshabilitadas", () => {
    const { e } = correr([{ tipo: "fuente/pedida", fuente: "youtube" }, { tipo: "fuente/pedida", fuente: "micro" }]);
    expect(e.fuente).toBe("youtube");
    expect(fuenteOcupada(e)).toBe(true);
  });

  it("permiso rechazado deja la fuente libre para una segunda sesión exitosa", () => {
    const { e, efectos } = correr([
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/rechazada", aviso: "Hace falta permitir compartir esta pestaña." },
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/activa", offsetMs: 72_000, senal: "pista-muda" },
    ]);
    expect(e).toMatchObject({ estado: "escuchando", epoch: 1, offsetMs: 72_000, aviso: null });
    expect(efectos.map((f) => f.tipo)).toEqual(["soltar-recursos", "reiniciar-motor"]);
  });

  it("solo los finales de la época actual llegan al director; los tardíos se descartan", () => {
    const { e, efectos } = correr([
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/activa" },
      { tipo: "voz/final", epoch: 1, segmento: segmento(0, 2, "Uno."), recibidoMs: 10 },
      { tipo: "voz/final", epoch: 0, segmento: segmento(2, 3, "De otra fuente."), recibidoMs: 11 },
      { tipo: "voz/final", epoch: 1, segmento: { ...segmento(3, 4, "x"), final: false }, recibidoMs: 12 },
    ]);
    expect(entregados(efectos)).toEqual(["Uno."]);
    expect(e.finales.map((f) => f.seq)).toEqual([1]);
  });

  it("en pausa no consume pero no pierde la última frase; al reanudar la entrega", () => {
    const { e, efectos } = correr([
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/activa" },
      { tipo: "fuente/pausada" },
      { tipo: "voz/final", epoch: 1, segmento: segmento(0, 2, "Dicha antes de pausar."), recibidoMs: 10 },
    ]);
    expect(entregados(efectos)).toEqual([]);
    expect(e.ultimaFrase).toBe("Dicha antes de pausar.");
    const r = correr([{ tipo: "fuente/reanudada" }], e);
    expect(entregados(r.efectos)).toEqual(["Dicha antes de pausar."]);
  });

  it("un salto invalida lo anterior y reinicia explícitamente desde el nuevo tiempo", () => {
    const { e, efectos } = correr([
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/activa" },
      { tipo: "fuente/salto", aMs: 95_000 },
      { tipo: "voz/final", epoch: 1, segmento: segmento(0, 2, "vieja"), recibidoMs: 10 },
    ]);
    expect(e.epoch).toBe(2);
    expect(e.aviso).toContain("01:35");
    expect(efectos.at(-1)).toEqual({ tipo: "reiniciar-motor", desdeMs: 95_000 });
    expect(entregados(efectos)).toEqual([]);
  });

  it("al terminar drena una vez y después no entra nada; se puede repetir sin recargar", () => {
    const { e, efectos } = correr([
      { tipo: "fuente/pedida", fuente: "replay" },
      { tipo: "fuente/activa" },
      { tipo: "fuente/drenando" },
      { tipo: "voz/final", epoch: 1, segmento: segmento(0, 2, "La última."), recibidoMs: 10 },
      { tipo: "fuente/terminada" },
      { tipo: "voz/final", epoch: 1, segmento: segmento(2, 3, "Tarde."), recibidoMs: 11 },
    ]);
    expect(entregados(efectos)).toEqual(["La última."]);
    expect(efectos.filter((f) => f.tipo === "drenar")).toHaveLength(1);
    expect(e.estado).toBe("terminada");
    expect(e.finales).toHaveLength(1);
    const otra = correr([{ tipo: "fuente/pedida", fuente: "youtube" }, { tipo: "fuente/activa" }], e);
    expect(otra.e).toMatchObject({ estado: "escuchando", epoch: 2, finales: [] });
  });

  it("el registro LG-26 lleva tiempos relativos al recorte y el offset aparte, y se reimporta", () => {
    const { e } = correr([
      { tipo: "fuente/pedida", fuente: "youtube" },
      { tipo: "fuente/activa", offsetMs: 72_000 },
      { tipo: "voz/final", epoch: 1, segmento: segmento(1, 3, "Hola."), recibidoMs: 10 },
    ]);
    const r = registroDe(e, { video: "HX1Sxg4avKI", inicioS: 72, finS: 292 });
    expect(RegistroEnsayoSchema.parse(r)).toMatchObject({ offsetMs: 72_000, segmentos: [{ startMs: 1000, endMs: 3000, text: "Hola." }] });
    expect(JSON.stringify(r)).not.toContain("recibidoMs");
  });
});

describe("diagnóstico", () => {
  it("percentiles sin interpolar y estadística que ignora lo desconocido", () => {
    expect(percentil([], 50)).toBeNull();
    expect(percentil([5, 1, 3], 50)).toBe(3);
    expect(percentil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(estadistica([1, null, 3, undefined, -1])).toEqual({ n: 2, p50: 1, p95: 3, max: 3 });
  });

  it("resume una corrida: separa espera, modelo y render; cobertura y genéricas", () => {
    const base: MedicionLectura = {
      sesion: "s", corrida: "B", epoch: 1, seq: 1, rev: 1, finAudio: 900, recibido: 1000, enviado: 1650,
      respondido: 2650, servidorMs: 800, primerCambio: 2700, estable: 3000, dibujo: "svg", sinCambio: false, generica: false, cacheLeidos: 10,
    };
    const r = resumirCorrida("B", [base, { ...base, seq: 2, primerCambio: null, sinCambio: true }, { ...base, seq: 3, generica: true, dibujo: "slide" }], contadoresVacios());
    expect(r.lecturas).toBe(3);
    expect(r.cobertura).toBeCloseTo(2 / 3);
    expect(r.genericas).toBe(1);
    expect(r.total).toMatchObject({ n: 2, p50: 1700 });
    expect(r.asr.p50).toBe(100);
    expect(r.espera.p50).toBe(650);
    expect(r.modelo.p50).toBe(1000);
    expect(r.render.p50).toBe(50);
    expect(r.meta).toEqual({ mediana: true, p95: true });
  });
});
