import { describe, expect, it } from "vitest";
import { inicioVisual, type Intencion } from "@/core/dominio/visual";
import { reducirVisual, type EstadoVisual } from "@/core/sesion/visual";
import { leerMensajeReproductor, ORIGEN_YOUTUBE, rangoYoutube, segundosDeMmss, urlEmbed, mmssDe } from "@/lib/youtube";
import { ESQUEMA_LECTURA, ESQUEMA_V2, ESQUEMA_VISUAL, SISTEMA_DIRECTOR, SISTEMA_V2, SISTEMA_VISUAL } from "@/lib/prompts";
import { LecturaSchema } from "@/lib/lienzo";

const orden = (accion: Intencion["accion"], evidencia: string, valor: number | null = null, mapa?: Intencion["mapa"]): Intencion => ({
  accion,
  evidencia,
  certeza: 0.95,
  valor,
  ...(mapa ? { mapa } : {}),
});
let seq = 0;
const leer = (e: EstadoVisual, o: unknown, nuevo: string, transicion?: "continua" | "pagina" | "idea" | "tema") =>
  reducirVisual(e, { tipo: "lectura", orden: o, nuevo, nueva: transicion !== undefined && transicion !== "continua", seq: ++seq, epoch: e.foto.epoch, transicion }, 1000 + seq * 100);
const v2 = (): EstadoVisual => ({ foto: inicioVisual(), seq: 0, mundo: 0 });

describe("mundo visual en V2: tres decisiones separadas", () => {
  it("una paginación conserva objeto, fase y cámara (mismo rev); Codex sin transición sale", () => {
    let e = leer(v2(), orden("mecanismo", "el disco mueve la biela"), "El disco mueve la biela y el pistón.", "idea");
    const antes = e.foto;
    e = leer(e, null, "Y sigue girando así, mirá la biela.", "pagina");
    expect(e.foto).toBe(antes);
    expect(e.mundo).toBe(0);
    // Codex (sin transición): una «nueva» sin visual sale del mundo.
    const codex = reducirVisual({ foto: antes, seq: 50 }, { tipo: "lectura", orden: null, nuevo: "otra", nueva: true, seq: 51, epoch: antes.epoch }, 9000);
    expect(codex.foto.plano).toBeNull();
  });

  it("invertir el giro mantiene fase y longitud de biela", () => {
    let e = leer(v2(), orden("mecanismo", "la biela"), "El disco mueve la biela.", "idea");
    e = leer(e, orden("radio", "más chico", 0.7), "Hacelo más chico.", "continua");
    const r = e.foto.radio;
    e = leer(e, orden("invertir", "invertí el giro"), "Ahora invertí el giro.", "continua");
    expect(e.foto.giro).toBeLessThan(0);
    expect(e.foto.radio).toBe(r);
    expect(e.foto.plano).toBe("mecanismo");
  });

  it("una orden visual se aplica aunque no haya texto nuevo para la slide (4 capas en vez de 10)", () => {
    let e = leer(v2(), orden("capas", "diez pisos", 10), "Tiene diez pisos de cables.", "idea");
    e = leer(e, orden("capas", "cuatro capas", 4), "Perdón, son cuatro capas, no diez.", "continua");
    expect(e.foto).toMatchObject({ plano: "capas", capas: 4 });
  });

  it("«no cierres» no cierra", () => {
    let e = leer(v2(), orden("abrir", "el canal está abierto"), "El canal del transistor está abierto.", "idea");
    const rev = e.foto.rev;
    e = leer(e, orden("cerrar", "cierres"), "No lo cierres todavía.", "continua");
    expect(e.foto).toMatchObject({ abierto: true, rev });
  });

  it("una corrección de valor reemplaza la anterior sin perder la unidad (10 → 6 → 8)", () => {
    const mapa = (ahora: number) => ({
      relacion: "magnitudes" as const,
      foco: 1,
      unidad: "productos",
      enlaces: [],
      objetos: [
        { nombre: "Antes", forma: "tienda" as const, cantidad: 10 },
        { nombre: "Ahora", forma: "tienda" as const, cantidad: ahora },
      ],
    });
    let e = leer(v2(), orden("mapa", "compraba diez", null, mapa(6)), "Antes compraba diez productos y ahora seis.", "idea");
    e = leer(e, orden("mapa", "eran ocho", null, mapa(8)), "Me corrijo: eran ocho.", "continua");
    expect(e.foto.mapa?.objetos[1]).toEqual({ nombre: "Ahora", forma: "tienda", cantidad: 8 });
    expect(e.foto.mapa?.unidad).toBe("productos");
  });

  it("un cambio de tema real libera el mundo previo aunque traiga otro visual", () => {
    let e = leer(v2(), orden("mecanismo", "la biela"), "El disco mueve la biela.", "idea");
    e = leer(e, orden("canal", "del transistor"), "Ahora hablemos del transistor.", "tema");
    expect(e.mundo).toBe(1);
    expect(e.foto.plano).toBe("canal");
    expect(e.foto.previo).toBeNull();
    e = leer(e, null, "Y de finanzas.", "tema");
    expect(e.foto.plano).toBeNull();
    expect(e.mundo).toBe(2);
  });
});

describe("YouTube en el laboratorio", () => {
  it("valida video, inicio y fin en mm:ss", () => {
    expect(segundosDeMmss("01:12")).toBe(72);
    expect(segundosDeMmss("1:02:03")).toBe(3723);
    expect(segundosDeMmss("1:75")).toBeNull();
    expect(rangoYoutube("https://youtu.be/HX1Sxg4avKI?t=72", "", "04:52")).toEqual({ ok: true, rango: { id: "HX1Sxg4avKI", inicioS: 72, finS: 292 } });
    expect(rangoYoutube("https://www.youtube.com/shorts/HX1Sxg4avKI").ok).toBe(true);
    expect(rangoYoutube("https://youtube.com/embed/HX1Sxg4avKI?start=30").ok && rangoYoutube("https://youtube.com/embed/HX1Sxg4avKI?start=30")).toMatchObject({ rango: { inicioS: 30 } });
    expect(rangoYoutube("https://youtu.be/HX1Sxg4avKI?t=72", "", "01:00")).toMatchObject({ ok: false });
    expect(rangoYoutube("https://youtu.be/HX1Sxg4avKI", "00:00", "40:00")).toMatchObject({ ok: false });
    expect(rangoYoutube("https://evil.com/watch?v=HX1Sxg4avKI")).toMatchObject({ ok: false });
    expect(mmssDe(292)).toBe("04:52");
  });

  it("precarga el embed oficial sin cookies, con la API de mensajes y el rango", () => {
    const u = new URL(urlEmbed({ id: "HX1Sxg4avKI", inicioS: 72, finS: 292 }, "http://localhost:3301"));
    expect(u.origin).toBe(ORIGEN_YOUTUBE);
    expect(u.pathname).toBe("/embed/HX1Sxg4avKI");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ enablejsapi: "1", start: "72", end: "292", origin: "http://localhost:3301" });
  });

  it("solo acepta mensajes del origen oficial y de la ventana del iframe", () => {
    const ventana = {};
    const msg = (data: unknown, origin = ORIGEN_YOUTUBE, source: unknown = ventana) => leerMensajeReproductor({ origin, source, data }, ventana);
    expect(msg(JSON.stringify({ event: "onReady" }))).toEqual([{ tipo: "listo" }]);
    expect(msg(JSON.stringify({ event: "infoDelivery", info: { currentTime: 80.5, playerState: 1 } }))).toEqual([
      { tipo: "tiempo", s: 80.5 },
      { tipo: "estado", estado: "reproduciendo" },
    ]);
    expect(msg(JSON.stringify({ event: "onError", info: 150 }))).toEqual([{ tipo: "error", codigo: 150, embedDenegado: true }]);
    expect(msg(JSON.stringify({ event: "onReady" }), "https://www.youtube.com")).toEqual([]);
    expect(msg(JSON.stringify({ event: "onReady" }), ORIGEN_YOUTUBE, {})).toEqual([]);
    expect(msg("no es json")).toEqual([]);
  });
});

describe("prompts y esquemas por modo", () => {
  it("V1 conserva su prompt y esquema; V2 agrega cambio editorial sobre la escena de Codex", () => {
    expect(SISTEMA_VISUAL.startsWith(SISTEMA_DIRECTOR)).toBe(true);
    expect(SISTEMA_V2.startsWith(SISTEMA_VISUAL)).toBe(true);
    expect(ESQUEMA_LECTURA.required).not.toContain("cambio");
    expect(ESQUEMA_VISUAL.required).not.toContain("cambio");
    expect(ESQUEMA_V2.required).toContain("cambio");
    expect(ESQUEMA_V2.required).toContain("visual");
  });

  it("la lectura acepta «cambio» solo con valores conocidos", () => {
    const base = { tema: "a", tipo: "concepto", accion: "nueva", titulo: "t", idea: "i", puntos: [], dato: null, visual_rico: false, visual_idea: null, confianza: 0.8 };
    expect(LecturaSchema.parse({ ...base, cambio: "pagina" }).cambio).toBe("pagina");
    expect(LecturaSchema.parse({ ...base, cambio: "borrar todo" }).cambio).toBeNull();
    expect(LecturaSchema.parse(base).cambio).toBeUndefined();
  });
});
