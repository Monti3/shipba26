import { describe, expect, it } from "vitest";
import { ensobrar, firmar, leerMensajeEstudio, leerMensajePublico, TRAMO_CODIGO, VERSION_ENLACE, type CuerpoEstudio, type CuerpoPublico, type MensajeEstudio } from "../dominio/enlace";
import { atenderPedido, emisionInicial, emitirEstado, emitirReel, emitirSub, emitirTablero, foto, latido, type EstadoEmision, type SlideFuente, type TableroFuente } from "./emision";
import {
  codigoCompleto,
  codigoListo,
  codigoParcial,
  demoraReintento,
  inicioLocal,
  navegacion,
  recepcionInicial,
  reducirRecepcion,
  resumirLatencia,
  senal,
  type EfectoRecepcion,
  type EstadoRecepcion,
  type EventoRecepcion,
} from "./recepcion";

const PALETA = { fondo: "#000", texto: "#fff", acento: "#0f0", acento2: "#0ff" };
const slide = (id: string, rica: Partial<SlideFuente["rica"]> = {}, titulo = `Idea ${id}`): SlideFuente => ({
  id,
  tema: "Tema",
  tipo: "proceso",
  titulo,
  idea: "Una idea",
  puntos: ["a", "b"],
  dato: null,
  versionBase: 1,
  rica: { estado: "no", version: 0, html: null, ...rica },
});
const tablero = (...slides: SlideFuente[]): TableroFuente => ({
  orden: slides.map((s) => s.id),
  actual: slides[slides.length - 1]?.id ?? null,
  slides: Object.fromEntries(slides.map((s) => [s.id, s])),
});

/**
 * Un estudio y un celular unidos por un cable de mentira. El reloj se mueve a mano;
 * el reloj del celular está corrido `desfase` ms respecto del estudio.
 */
function mundo({ desfase = 0, retardo = 0 } = {}) {
  let emi: EstadoEmision = emisionInicial();
  let cel: EstadoRecepcion = recepcionInicial("cel-1");
  let ahora = 100_000;
  let perder: ((m: MensajeEstudio) => boolean) | null = null;
  const alCelular: MensajeEstudio[] = [];
  const delCelular: CuerpoPublico[] = [];
  const efectos: EfectoRecepcion[] = [];
  let abierto = false;
  let estudioVivo = true;

  const despachar = (ev: EventoRecepcion) => {
    const [s, ef] = reducirRecepcion(cel, ev, ahora - desfase);
    cel = s;
    for (const e of ef) {
      efectos.push(e);
      if (e.tipo === "enviar") {
        delCelular.push(e.mensaje);
        if (abierto) pedido(e.mensaje);
      }
    }
  };
  const emitir = (cuerpos: CuerpoEstudio[]) => {
    for (const c of cuerpos) {
      const m = ensobrar(c, "epoca-1", ahora);
      if (perder?.(m)) {
        perder = null;
        continue;
      }
      alCelular.push(m);
      if (abierto) {
        ahora += retardo;
        despachar({ tipo: "mensaje", mensaje: m });
      }
    }
  };
  const pedido = (c: CuerpoPublico) => {
    if (!estudioVivo) return;
    ahora += retardo;
    const r = atenderPedido(emi, firmar(c), ahora);
    emi = r.estado;
    emitir(r.foto ? [...r.mensajes, foto(emi)] : r.mensajes);
  };
  return {
    get emi() {
      return emi;
    },
    get cel() {
      return cel;
    },
    get ahora() {
      return ahora;
    },
    alCelular,
    delCelular,
    efectos,
    avanzar: (ms: number) => void (ahora += ms),
    despachar,
    estudio: {
      estado: (vivo: boolean) => {
        const [s, m] = emitirEstado(emi, { vivo, inicio: vivo ? ahora : null });
        emi = s;
        emitir(m);
      },
      tablero: (t: TableroFuente, parciales: Record<string, string> = {}) => {
        const [s, m] = emitirTablero(emi, t, PALETA, parciales);
        emi = s;
        emitir(m);
        return m;
      },
      sub: (parcial: string) => {
        const [s, m] = emitirSub(emi, { parcial, final: "" });
        emi = s;
        emitir(m);
      },
      reel: (id: string) => {
        const [s, m] = emitirReel(emi, { id, titulo: id, url: "u", duracionMs: 1, texto: "" });
        emi = s;
        emitir(m);
      },
      latido: () => emitir([latido(emi)]),
    },
    /** El celular abre el canal (el primer «reintentar» lo arranca). */
    entrar: () => {
      despachar({ tipo: "reintentar" });
      abierto = true;
      despachar({ tipo: "transporte", estado: "abierto" });
    },
    cortar: () => {
      abierto = false;
      despachar({ tipo: "transporte", estado: "caido" });
    },
    reabrir: () => {
      abierto = true;
      despachar({ tipo: "transporte", estado: "abierto" });
    },
    apagarEstudio: () => void (estudioVivo = false),
    perderProximo: (f: (m: MensajeEstudio) => boolean) => void (perder = f),
    tic: (ms = 1000) => {
      ahora += ms;
      despachar({ tipo: "tic" });
    },
  };
}

const CODIGO = "<script>" + "dibujar();".repeat(40) + "</script>";

describe("protocolo del enlace (v2)", () => {
  it("un mensaje con sobre viaja y se valida al llegar", () => {
    const m = ensobrar({ k: "sub", sub: { parcial: "hola", final: "" } }, "e", 5);
    expect(m).toMatchObject({ v: VERSION_ENLACE, e: "e", t: 5 });
    expect(leerMensajeEstudio(JSON.parse(JSON.stringify(m)))).toEqual({ ok: true, mensaje: m });
    expect(leerMensajePublico(firmar({ k: "hola", id: "c", desde: 3 }))).toMatchObject({ ok: true });
  });

  it("lo que no entiende no rompe: inválido o versión más nueva (hay que recargar)", () => {
    expect(leerMensajeEstudio({ k: "sub" })).toMatchObject({ ok: false, motivo: "invalido" });
    expect(leerMensajeEstudio(null)).toMatchObject({ ok: false, motivo: "invalido" });
    expect(leerMensajeEstudio({ k: "algo-nuevo", v: VERSION_ENLACE + 1 })).toMatchObject({ ok: false, motivo: "version" });
  });
});

describe("emisión: el estudio manda solo lo que cambió", () => {
  it("la slide base sale apenas existe, en un mensaje chico y sin código", () => {
    const w = mundo();
    const m = w.estudio.tablero(tablero(slide("s1", { estado: "generando", version: 1 })));
    expect(m.map((x) => x.k)).toEqual(["slide"]);
    expect(JSON.stringify(m).length).toBeLessThan(600);
    expect(w.estudio.tablero(tablero(slide("s1", { estado: "generando", version: 1 })))).toEqual([]);
  });

  it("el código de la interactiva viaja por deltas: cada vez solo lo nuevo", () => {
    const w = mundo();
    const t = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(t);
    const a = w.estudio.tablero(t, { s1: CODIGO.slice(0, 50) });
    const b = w.estudio.tablero(t, { s1: CODIGO.slice(0, 120) });
    expect(a).toEqual([{ k: "codigo", id: "s1", version: 1, desde: 0, texto: CODIGO.slice(0, 50) }]);
    expect(b).toEqual([{ k: "codigo", id: "s1", version: 1, desde: 50, texto: CODIGO.slice(50, 120) }]);
  });

  it("al quedar lista manda el resto del código ANTES del aviso, y nunca todo de nuevo", () => {
    const w = mundo();
    const gen = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(gen);
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 300) });
    const m = w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO })));
    expect(m.map((x) => x.k)).toEqual(["codigo", "rica"]);
    expect(m[0]).toMatchObject({ desde: 300, texto: CODIGO.slice(300) });
    expect(m[1]).toMatchObject({ estado: "lista", largo: CODIGO.length });
  });

  it("si el código final difiere del parcial, reescribe desde donde cambia", () => {
    const w = mundo();
    const gen = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(gen, { s1: "abcdef  " });
    const m = w.estudio.tablero(tablero(slide("s1", { estado: "probando", version: 1, html: "abcXYZ" })));
    expect(m[0]).toMatchObject({ k: "codigo", desde: 3, texto: "XYZ" });
    expect(m[1]).toMatchObject({ k: "rica", estado: "probando", largo: 6 });
  });

  it("un código largo se parte en tramos", () => {
    const w = mundo();
    const largo = "x".repeat(TRAMO_CODIGO * 2 + 10);
    const m = w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: largo })));
    expect(m.filter((x) => x.k === "codigo").map((x) => (x.k === "codigo" ? [x.desde, x.texto.length] : null))).toEqual([
      [0, TRAMO_CODIGO],
      [TRAMO_CODIGO, TRAMO_CODIGO],
      [TRAMO_CODIGO * 2, 10],
    ]);
  });

  it("la foto es liviana: muchas slides con interactiva no llevan una sola línea de código", () => {
    const w = mundo();
    const slides = Array.from({ length: 12 }, (_, i) => slide(`s${i}`, { estado: "lista", version: 1, html: "y".repeat(9000) }));
    w.estudio.tablero(tablero(...slides));
    const f = foto(w.emi);
    expect(JSON.stringify(f)).not.toContain("yyyy");
    expect(JSON.stringify(f).length).toBeLessThan(6000);
    expect(f.k === "foto" && f.slides[0].rica).toEqual({ estado: "lista", version: 1, largo: 9000 });
  });

  it("si cien celulares piden el mismo código a la vez, se reenvía una sola vez", () => {
    const w = mundo();
    w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO })));
    const pedir = firmar({ k: "pedir", id: "a", rica: "s1", version: 1, desde: 0 });
    const uno = atenderPedido(w.emi, pedir, 1000);
    expect(uno.mensajes).toHaveLength(1);
    expect(atenderPedido(uno.estado, { ...pedir, id: "b" }, 1100).mensajes).toEqual([]);
    expect(atenderPedido(uno.estado, { ...pedir, id: "c" }, 3000).mensajes).toHaveLength(1);
  });

  it("los pings tienen tope por segundo", () => {
    let e = emisionInicial();
    let contestados = 0;
    for (let i = 0; i < 50; i++) {
      const r = atenderPedido(e, firmar({ k: "ping", id: `c${i}`, t0: 1 }), 5000 + i);
      e = r.estado;
      contestados += r.mensajes.length;
    }
    expect(contestados).toBe(20);
  });
});

describe("recepción: entrar tarde", () => {
  it("saluda, recibe la foto y pide solo el código que necesita", () => {
    const w = mundo();
    w.estudio.estado(true);
    w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO }), slide("s2", { estado: "lista", version: 2, html: "<p>dos</p>" })));
    w.estudio.sub("venía diciendo");
    w.estudio.reel("r1");
    expect(w.cel.orden).toEqual([]);

    w.entrar();
    expect(w.delCelular[0]).toMatchObject({ k: "hola", desde: 0 });
    expect(w.cel).toMatchObject({ tieneFoto: true, orden: ["s1", "s2"], actual: "s2", estado: { vivo: true }, sub: { parcial: "venía diciendo" } });
    expect(w.cel.reels.map((r) => r.id)).toEqual(["r1"]);
    expect(senal(w.cel)).toBe("conectado");
    // Pidió la actual; la otra se rellena después, de a una por tic.
    expect(w.delCelular.filter((m) => m.k === "pedir").map((m) => m.k === "pedir" && m.rica)).toEqual(["s2"]);
    expect(codigoListo(w.cel, "s2")).toBe("<p>dos</p>");
    expect(codigoListo(w.cel, "s1")).toBeNull();
    w.tic();
    expect(codigoListo(w.cel, "s1")).toBe(CODIGO);
    // Los reels que ya estaban no se anuncian como nuevos.
    expect(w.efectos.some((e) => e.tipo === "reel-nuevo")).toBe(false);
  });

  it("entra con la interactiva a medio escribir: pide lo anterior y sigue con los deltas", () => {
    const w = mundo();
    const gen = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 200) });
    w.entrar();
    expect(codigoParcial(w.cel, "s1")).toBe(CODIGO.slice(0, 200));
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 320) });
    expect(codigoParcial(w.cel, "s1")).toBe(CODIGO.slice(0, 320));
    w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO })));
    expect(codigoListo(w.cel, "s1")).toBe(CODIGO);
    expect(codigoParcial(w.cel, "s1")).toBeNull();
  });

  it("mientras el estudio la prueba, el código completo ya se puede precargar, pero no mostrar", () => {
    const w = mundo();
    w.entrar();
    w.estudio.tablero(tablero(slide("s1", { estado: "generando", version: 1 })), { s1: CODIGO.slice(0, 90) });
    expect(codigoCompleto(w.cel, "s1")).toBeNull();
    w.estudio.tablero(tablero(slide("s1", { estado: "probando", version: 1, html: CODIGO })));
    expect(codigoCompleto(w.cel, "s1")).toBe(CODIGO);
    expect(codigoListo(w.cel, "s1")).toBeNull();
    w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO })));
    expect(codigoListo(w.cel, "s1")).toBe(CODIGO);
  });

  it("si mira una slide vieja, su código se pide en el momento", () => {
    const w = mundo();
    w.estudio.tablero(tablero(slide("s1", { estado: "lista", version: 1, html: CODIGO }), slide("s2")));
    w.entrar();
    expect(codigoListo(w.cel, "s1")).toBeNull();
    w.despachar({ tipo: "mirar", id: "s1" });
    expect(codigoListo(w.cel, "s1")).toBe(CODIGO);
  });
});

describe("recepción: secuencia, duplicados y mensajes perdidos", () => {
  it("un mensaje repetido o viejo se descarta", () => {
    const w = mundo();
    w.entrar();
    w.estudio.tablero(tablero(slide("s1")));
    w.estudio.tablero(tablero(slide("s1"), slide("s2")));
    const antes = w.cel;
    const viejo = w.alCelular.find((m) => m.k === "slide")!;
    w.despachar({ tipo: "mensaje", mensaje: viejo });
    expect(w.cel.orden).toEqual(["s1", "s2"]);
    expect(w.cel.n).toBe(antes.n);
    expect(w.cel.diag.duplicados).toBe(1);
  });

  it("se pierde un mensaje numerado: el siguiente delata el salto y se pide la foto", () => {
    const w = mundo();
    w.entrar();
    w.estudio.tablero(tablero(slide("s1")));
    w.perderProximo((m) => m.k === "slide");
    w.estudio.tablero(tablero(slide("s1"), slide("s2")));
    expect(w.cel.orden).toEqual(["s1"]);
    w.avanzar(2000);
    w.estudio.tablero(tablero(slide("s1"), slide("s2"), slide("s3")));
    expect(w.cel.diag.huecos).toBe(1);
    expect(w.cel.orden).toEqual(["s1", "s2", "s3"]);
    expect(Object.keys(w.cel.slides)).toEqual(["s1", "s2", "s3"]);
  });

  it("se pierde el último mensaje y no pasa nada más: el latido lo detecta", () => {
    const w = mundo();
    w.entrar();
    w.avanzar(2000);
    w.perderProximo((m) => m.k === "estado");
    w.estudio.estado(true);
    expect(w.cel.estado.vivo).toBe(false);
    w.estudio.latido();
    expect(w.cel.estado.vivo).toBe(true);
    expect(w.cel.diag).toMatchObject({ huecos: 1, fotos: 2 });
  });

  it("se pierde un delta de código: pide exactamente desde donde le falta", () => {
    const w = mundo();
    w.entrar();
    const gen = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 100) });
    w.perderProximo((m) => m.k === "codigo");
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 180) });
    w.avanzar(1000);
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 260) });
    expect(w.delCelular.filter((m) => m.k === "pedir").at(-1)).toMatchObject({ rica: "s1", version: 1, desde: 100 });
    expect(codigoParcial(w.cel, "s1")).toBe(CODIGO.slice(0, 260));
  });

  it("un tramo reenviado para otro celular no pisa lo que ya tengo", () => {
    const w = mundo();
    w.entrar();
    const gen = tablero(slide("s1", { estado: "generando", version: 1 }));
    w.estudio.tablero(gen, { s1: CODIGO.slice(0, 300) });
    w.despachar({ tipo: "mensaje", mensaje: ensobrar({ k: "codigo", id: "s1", version: 1, desde: 0, texto: CODIGO.slice(0, 120) }, "epoca-1", w.ahora) });
    expect(codigoParcial(w.cel, "s1")).toBe(CODIGO.slice(0, 300));
  });

  it("un reintento del artista (versión nueva) descarta el código anterior", () => {
    const w = mundo();
    w.entrar();
    w.estudio.tablero(tablero(slide("s1", { estado: "generando", version: 1 })), { s1: "viejo viejo viejo" });
    w.estudio.tablero(tablero(slide("s1", { estado: "generando", version: 2 })), { s1: "nue" });
    expect(codigoParcial(w.cel, "s1")).toBe("nue");
    w.despachar({ tipo: "mensaje", mensaje: ensobrar({ k: "codigo", id: "s1", version: 1, desde: 17, texto: "tarde" }, "epoca-1", w.ahora) });
    expect(codigoParcial(w.cel, "s1")).toBe("nue");
  });

  it("el estudio se recarga (época nueva): lo anterior no vale y se pide la foto", () => {
    const w = mundo();
    w.entrar();
    w.estudio.tablero(tablero(slide("s1"), slide("s2")));
    w.avanzar(2000);
    w.apagarEstudio();
    w.despachar({ tipo: "mensaje", mensaje: ensobrar({ k: "latido", n: 0, vivo: false }, "epoca-2", w.ahora) });
    expect(w.cel).toMatchObject({ epoca: "epoca-2", n: 0, orden: [], tieneFoto: false });
    expect(w.delCelular.at(-1)).toMatchObject({ k: "hola", desde: 0 });
  });

  it("un reel nuevo se avisa una sola vez", () => {
    const w = mundo();
    w.entrar();
    w.estudio.reel("r1");
    w.despachar({ tipo: "mensaje", mensaje: w.alCelular.find((m) => m.k === "reel")! });
    expect(w.efectos.filter((e) => e.tipo === "reel-nuevo")).toHaveLength(1);
  });
});

describe("recepción: reconexión", () => {
  it("la espera entre intentos crece y tiene tope", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map((i) => demoraReintento(i))).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
    expect(demoraReintento(2, 0)).toBe(1500);
    expect(demoraReintento(2, 1)).toBe(2500);
  });

  it("se cae el canal: reconectando, reintenta con espera creciente y al volver se pone al día", () => {
    const w = mundo();
    w.estudio.estado(true);
    w.entrar();
    w.estudio.tablero(tablero(slide("s1")));
    w.cortar();
    expect(senal(w.cel)).toBe("reconectando");
    expect(w.efectos.at(-1)).toEqual({ tipo: "cerrar" });
    const primera = w.cel.reintentoEn! - (w.ahora - 0);
    expect(primera).toBeGreaterThanOrEqual(375);
    expect(primera).toBeLessThanOrEqual(625);

    // Mientras tanto el estudio sigue.
    w.estudio.tablero(tablero(slide("s1"), slide("s2")));
    w.tic();
    expect(w.efectos.at(-1)).toEqual({ tipo: "abrir" });
    // El intento falla: la segunda espera es más larga.
    w.despachar({ tipo: "transporte", estado: "caido" });
    expect(w.cel.reintentoEn! - w.ahora).toBeGreaterThanOrEqual(750);
    w.tic(2000);
    w.reabrir();
    expect(w.delCelular.filter((m) => m.k === "hola").at(-1)).toMatchObject({ desde: 2 });
    expect(w.cel.orden).toEqual(["s1", "s2"]);
    expect(senal(w.cel)).toBe("conectado");
    expect(w.cel.diag.reconexiones).toBe(1);
    expect(w.cel.intento).toBe(0);
  });

  it("tras varios intentos fallidos dice «sin conexión» y no parpadea mientras sigue probando", () => {
    const w = mundo();
    w.entrar();
    w.cortar();
    for (let i = 0; i < 5; i++) {
      w.tic(9000);
      w.despachar({ tipo: "transporte", estado: "caido" });
    }
    expect(senal(w.cel)).toBe("sin-conexion");
    w.tic(9000);
    expect(w.efectos.at(-1)).toEqual({ tipo: "abrir" });
    expect(senal(w.cel)).toBe("sin-conexion");
    w.reabrir();
    expect(w.cel.enlace).toBe("conectado");
  });

  it("un intento que nunca contesta vence y se reintenta", () => {
    const w = mundo();
    w.despachar({ tipo: "reintentar" });
    expect(w.cel.enlace).toBe("conectando");
    for (let i = 0; i < 8; i++) w.tic();
    expect(w.cel.reintentoEn).not.toBeNull();
    expect(senal(w.cel)).toBe("reconectando");
  });

  it("sin red no insiste; cuando vuelve, reconecta enseguida", () => {
    const w = mundo();
    w.entrar();
    w.despachar({ tipo: "red", enLinea: false });
    expect(senal(w.cel)).toBe("sin-conexion");
    const antes = w.efectos.length;
    w.tic(20_000);
    expect(w.efectos.slice(antes).some((e) => e.tipo === "abrir")).toBe(false);
    w.despachar({ tipo: "red", enLinea: true });
    expect(w.efectos.at(-1)).toEqual({ tipo: "abrir" });
    expect(senal(w.cel)).toBe("reconectando");
  });

  it("vuelve de segundo plano: si fue un rato largo abre un canal nuevo; si fue corto, solo se pone al día", () => {
    const w = mundo();
    w.entrar();
    w.despachar({ tipo: "visibilidad", visible: false });
    w.avanzar(1500);
    w.despachar({ tipo: "visibilidad", visible: true });
    expect(w.cel.enlace).toBe("conectado");
    expect(w.delCelular.at(-1)).toMatchObject({ k: "hola" });

    w.despachar({ tipo: "visibilidad", visible: false });
    w.avanzar(60_000);
    w.despachar({ tipo: "visibilidad", visible: true });
    expect(w.efectos.at(-1)).toEqual({ tipo: "abrir" });
    expect(senal(w.cel)).toBe("reconectando");
  });

  it("el estudio deja de latir: se reabre el canal una vez y después se avisa «sin señal del speaker»", () => {
    const w = mundo();
    w.estudio.estado(true);
    w.entrar();
    const aperturas = () => w.efectos.filter((e) => e.tipo === "abrir").length;
    const antes = aperturas();
    w.apagarEstudio();
    for (let i = 0; i < 10; i++) w.tic();
    expect(aperturas()).toBe(antes + 1);
    // El canal vuelve a abrir, pero del otro lado no hay nadie.
    w.despachar({ tipo: "transporte", estado: "abierto" });
    for (let i = 0; i < 20; i++) w.tic();
    expect(aperturas()).toBe(antes + 1);
    expect(senal(w.cel)).toBe("sin-estudio");
    // Vuelve el estudio.
    w.reabrir();
    w.estudio.latido();
    expect(senal(w.cel)).toBe("conectado");
  });

  it("la charla todavía no empezó: nadie contesta y queda esperando, saludando cada tanto", () => {
    const w = mundo();
    w.despachar({ tipo: "reintentar" });
    w.despachar({ tipo: "transporte", estado: "abierto" });
    expect(senal(w.cel)).toBe("conectando");
    for (let i = 0; i < 12; i++) w.tic();
    expect(senal(w.cel)).toBe("sin-estudio");
    expect(w.delCelular.filter((m) => m.k === "hola").length).toBeGreaterThanOrEqual(3);
  });

  it("protocolo más nuevo que esta página: pide recargar", () => {
    const w = mundo();
    w.entrar();
    w.despachar({ tipo: "incompatible" });
    expect(senal(w.cel)).toBe("desactualizado");
  });
});

describe("latencia medida", () => {
  it("corrige el desfase de relojes con ping/pong y mide lo que tarda cada mensaje", () => {
    // El reloj del celular atrasa 7 s respecto del estudio; cada tramo de red tarda 60 ms.
    const w = mundo({ desfase: 7000, retardo: 60 });
    w.estudio.estado(true);
    w.entrar();
    w.tic(1500);
    expect(w.cel.reloj.rtt).toBe(120);
    expect(w.cel.reloj.desfase).toBe(7000);
    w.estudio.sub("hola");
    w.estudio.sub("hola qué tal");
    expect(w.cel.diag.latencias.slice(-2)).toEqual([60, 60]);
    // El cronómetro de la charla usa mi reloj, no el del estudio.
    expect(inicioLocal(w.cel)).toBe(w.cel.estado.inicio! - 7000);
  });

  it("sin pong todavía no inventa un número", () => {
    const s = recepcionInicial("c");
    const [x] = reducirRecepcion(s, { tipo: "mensaje", mensaje: ensobrar({ k: "sub", sub: { parcial: "a", final: "" } }, "e", 50) }, 99_999);
    expect(x.diag.latencias).toEqual([]);
    expect(resumirLatencia(x.diag.latencias)).toEqual({ ultima: null, mediana: null, p95: null, muestras: 0 });
  });

  it("resume última, mediana y p95", () => {
    expect(resumirLatencia([80, 60, 300, 70, 90])).toEqual({ ultima: 90, mediana: 80, p95: 300, muestras: 5 });
  });
});

describe("navegación entre slides", () => {
  const s = { orden: ["a", "b", "c"], actual: "c", slides: { a: {}, b: {}, c: {} } } as unknown as EstadoRecepcion;

  it("sin elegir nada sigue el vivo", () => {
    expect(navegacion(s, null)).toMatchObject({ id: "c", indice: 2, total: 3, siguiendo: true, anterior: "b", siguiente: null, nuevas: 0 });
  });

  it("si está atrás y llega una slide nueva, no lo arrastra: le avisa cuántas tiene adelante", () => {
    expect(navegacion(s, "a")).toMatchObject({ id: "a", indice: 0, siguiendo: false, anterior: null, siguiente: "b", nuevas: 2 });
    const mas = { ...s, orden: ["a", "b", "c", "d"], actual: "d", slides: { ...s.slides, d: {} } } as unknown as EstadoRecepcion;
    expect(navegacion(mas, "a")).toMatchObject({ id: "a", total: 4, nuevas: 3 });
    expect(navegacion(mas, null)).toMatchObject({ id: "d", siguiendo: true });
  });

  it("elegir la actual es volver al vivo; una elegida que ya no existe también", () => {
    expect(navegacion(s, "c").siguiendo).toBe(true);
    expect(navegacion(s, "zzz")).toMatchObject({ id: "c", siguiendo: true });
  });
});
