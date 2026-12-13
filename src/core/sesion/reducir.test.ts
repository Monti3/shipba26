import { describe, expect, it } from "vitest";
import { resumir } from "../dominio/metricas";
import { ESPERA_PRUEBA_MS } from "../dominio/slide";
import { lectura, lecturaRica, segmento } from "../pruebas/fabricas";
import { estadoInicial, type EstadoSesion } from "./estado";
import type { EfectoSesion, EventoSesion } from "./eventos";
import { instantaneaDe } from "./proyecciones";
import { reducirSesion } from "./reducir";

/** Pasa una lista de eventos y junta los efectos, como haría el store. */
function correr(eventos: EventoSesion[], desde: EstadoSesion = estadoInicial(), ahora = 1000) {
  let estado = desde;
  const efectos: EfectoSesion[] = [];
  for (const ev of eventos) {
    const [sig, ef] = reducirSesion(estado, ev, ahora);
    estado = sig;
    efectos.push(...ef);
  }
  return { estado, efectos };
}
const tipos = (efectos: EfectoSesion[]) => efectos.map((e) => e.tipo);
const EN_VIVO: EventoSesion = { tipo: "sesion/iniciada", id: "vivo-1", codigo: "ABCDE" };
const frase = (desde: number, hasta: number, texto = "Una frase completa."): EventoSesion => ({ tipo: "voz/final", segmento: segmento(desde, hasta, texto) });
const leyo = (l = lectura(), generacion = 1, tMs = 6000): EventoSesion => ({ tipo: "motor/lectura", generacion, lectura: l, tMs, ventana: "v", ms: 800 });

describe("sesión: ciclo de vida", () => {
  it("salir en vivo limpia la charla anterior y conserva brief y modo", () => {
    const antes = correr([{ tipo: "modo/cambiado", modo: "simulado" }, EN_VIVO, frase(0, 6), leyo()]).estado;
    expect(antes.lienzo.orden).toHaveLength(1);
    const { estado, efectos } = correr([{ tipo: "sesion/iniciada", id: "vivo-2", codigo: "FGHJK" }], antes, 5000);
    expect(estado.sesion).toEqual({ id: "vivo-2", codigo: "FGHJK", fase: "en-vivo", inicio: 5000, fin: null });
    expect(estado.lienzo.orden).toEqual([]);
    expect(estado.segmentos).toEqual([]);
    expect(estado.modo).toBe("simulado");
    expect(estado.director.generacion).toBe(antes.director.generacion + 1);
    expect(tipos(efectos)).toEqual(["cancelar-ricas"]);
  });

  it("descarta la respuesta de un motor que contesta para una charla anterior", () => {
    const { estado } = correr([EN_VIVO, frase(0, 6), { tipo: "sesion/reiniciada" }, leyo(lectura(), 1)]);
    expect(estado.lienzo.orden).toEqual([]);
  });

  it("al terminar lee lo que quedó sin leer, sin esperar la cadencia", () => {
    const { estado, efectos } = correr([EN_VIVO, frase(0, 2, "Corto"), { tipo: "sesion/terminada" }]);
    expect(estado.sesion.fase).toBe("terminada");
    expect(tipos(efectos)).toEqual(["cancelar-ricas", "leer"]);
  });
});

describe("sesión: director", () => {
  it("junta frases hasta que toca leer y pide UNA lectura con la ventana (la primera, a los 2,5–4 s)", () => {
    const { estado, efectos } = correr([EN_VIVO, frase(0, 2, "Hola."), frase(2, 4, "Sigo."), frase(4, 6, "Listo.")]);
    const leer = efectos.filter((e) => e.tipo === "leer");
    expect(leer).toEqual([{ tipo: "leer", generacion: 1, tMs: 4000, ventana: "Hola. Sigo.", nuevo: "Hola. Sigo.", segundos: 4 }]);
    expect(estado.director).toMatchObject({ enVuelo: true, leidos: 2, ultimaLecturaMs: 4000 });
    expect(estado.voz.final).toBe("Listo.");
  });

  it("con una lectura en vuelo no pide otra; al volver, lee lo acumulado", () => {
    const a = correr([EN_VIVO, frase(0, 6), frase(6, 15)]);
    expect(a.efectos.filter((e) => e.tipo === "leer")).toHaveLength(1);
    expect(a.estado.director.otraPendiente).toBe(true);
    const b = correr([leyo()], a.estado);
    expect(b.efectos.find((e) => e.tipo === "leer")).toMatchObject({ tMs: 15000, nuevo: "Una frase completa." });
  });

  it("si el motor falla, lo registra y sigue leyendo", () => {
    const a = correr([EN_VIVO, frase(0, 6), frase(6, 15), { tipo: "motor/lectura-fallo", generacion: 1, error: "HTTP 502" }]);
    expect(a.estado.registro.at(-1)).toMatchObject({ tipo: "error", texto: "Director: HTTP 502" });
    expect(a.efectos.filter((e) => e.tipo === "leer")).toHaveLength(2);
  });

  it("ignora segmentos vacíos o no finales", () => {
    const vacio = { ...segmento(0, 9, "   ") };
    const parcial = { ...segmento(0, 9), final: false };
    const { estado, efectos } = correr([EN_VIVO, { tipo: "voz/final", segmento: vacio }, { tipo: "voz/final", segmento: parcial }]);
    expect(estado.segmentos).toEqual([]);
    expect(tipos(efectos)).toEqual(["cancelar-ricas"]);
  });

  it("aplica la lectura, mide y corta el reel de la idea anterior al nacer una nueva", () => {
    const uno = correr([EN_VIVO, frase(0, 6), leyo()]);
    expect(uno.estado.lienzo.orden).toEqual(["s1"]);
    expect(tipos(uno.efectos)).not.toContain("cortar-reel");
    expect(resumir(uno.estado.mediciones, "director").ultimo).toBe(800);
    const dos = correr([frase(6, 12), leyo(lectura({ titulo: "Otra idea" }), 1, 12000)], uno.estado);
    expect(dos.efectos).toContainEqual({ tipo: "cortar-reel", titulo: "Qué es el corazón" });
    expect(dos.estado.lienzo.actual).toBe("s2");
  });

  it("mide voz→slide con el reloj de la sesión", () => {
    // Salió en vivo en t=1000; la frase terminó a los 6 s de charla; la slide aparece en t=8500.
    const a = correr([EN_VIVO, frase(0, 6)], estadoInicial(), 1000);
    const b = correr([leyo()], a.estado, 8500);
    expect(resumir(b.estado.mediciones, "voz-a-slide").ultimo).toBe(1500);
  });
});

describe("sesión: slide rica", () => {
  const conRica = () => correr([EN_VIVO, frase(0, 6), leyo(lecturaRica())]);

  it("camino feliz: generar → probar → lista", () => {
    const a = conRica();
    expect(a.efectos).toContainEqual({ tipo: "generar-rica", id: "s1", version: 1, reintento: null });
    expect(a.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "generando", version: 1, intentos: 1 });

    const b = correr([{ tipo: "rica/parcial", id: "s1", version: 1, texto: "<scr" }], a.estado);
    expect(b.estado.parciales).toEqual({ s1: "<scr" });

    const c = correr([{ tipo: "rica/generada", id: "s1", version: 1, html: "<b>ok</b>", ms: 4000 }], b.estado);
    expect(c.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "probando", html: "<b>ok</b>" });
    expect(c.estado.parciales).toEqual({});
    expect(c.efectos).toEqual([{ tipo: "vigilar-prueba", id: "s1", version: 1, ms: ESPERA_PRUEBA_MS }]);

    const d = correr([{ tipo: "rica/lista", id: "s1", version: 1 }], c.estado);
    expect(d.estado.lienzo.slides.s1.rica.estado).toBe("lista");
    expect(resumir(d.estado.mediciones, "artista").ultimo).toBe(4000);
  });

  it("si falla, reintenta UNA vez con el error y el código; a la segunda queda la base", () => {
    const a = conRica();
    const b = correr(
      [
        { tipo: "rica/generada", id: "s1", version: 1, html: "<b>roto</b>", ms: 1 },
        { tipo: "rica/fallo", id: "s1", version: 1, error: "x is not defined", origen: "slide" },
      ],
      a.estado,
    );
    expect(b.efectos.at(-1)).toEqual({ tipo: "generar-rica", id: "s1", version: 2, reintento: { error: "x is not defined", codigo: "<b>roto</b>" } });
    expect(b.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "generando", version: 2, intentos: 2 });

    const c = correr([{ tipo: "rica/fallo", id: "s1", version: 2, error: "HTTP 502", origen: "generacion" }], b.estado);
    expect(c.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "fallo", error: "HTTP 502" });
    expect(c.efectos).toEqual([]);
  });

  it("descarta respuestas y avisos de una versión vieja", () => {
    const a = conRica();
    const b = correr(
      [
        { tipo: "rica/fallo", id: "s1", version: 1, error: "red", origen: "generacion" }, // → versión 2
        { tipo: "rica/generada", id: "s1", version: 1, html: "viejo", ms: 1 },
        { tipo: "rica/lista", id: "s1", version: 1 },
        { tipo: "rica/parcial", id: "s1", version: 1, texto: "viejo" },
      ],
      a.estado,
    );
    expect(b.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "generando", version: 2, html: null });
    expect(b.estado.parciales).toEqual({});
  });

  it("un vencimiento solo cuenta si la slide sigue en prueba", () => {
    const a = conRica();
    const lista = correr(
      [
        { tipo: "rica/generada", id: "s1", version: 1, html: "ok", ms: 1 },
        { tipo: "rica/lista", id: "s1", version: 1 },
        { tipo: "rica/fallo", id: "s1", version: 1, error: "tarde", origen: "vencimiento" },
      ],
      a.estado,
    );
    expect(lista.estado.lienzo.slides.s1.rica.estado).toBe("lista");
  });

  it("una slide ya lista que rompe después también se recupera", () => {
    const a = conRica();
    const b = correr(
      [
        { tipo: "rica/generada", id: "s1", version: 1, html: "ok", ms: 1 },
        { tipo: "rica/lista", id: "s1", version: 1 },
        { tipo: "rica/fallo", id: "s1", version: 1, error: "WebGL perdido", origen: "slide" },
      ],
      a.estado,
    );
    expect(b.estado.lienzo.slides.s1.rica).toMatchObject({ estado: "generando", version: 2 });
  });
});

describe("sesión: reels y público", () => {
  const reel = { id: "reel-1", titulo: "Idea", tipo: "video/mp4", duracionMs: 9000, texto: "Hola.", urlLocal: "blob:1" };

  it("con sala abierta el reel se sube y recién entonces es público", () => {
    const a = correr([EN_VIVO, { tipo: "reel/cortado", reel }]);
    expect(a.estado.reels[0]).toMatchObject({ estado: "subiendo", urlPublica: null });
    expect(a.efectos).toContainEqual({ tipo: "subir-reel", id: "reel-1" });
    expect(instantaneaDe(a.estado).reels).toEqual([]);

    const b = correr([{ tipo: "reel/subido", id: "reel-1", url: "https://x/r.mp4", ms: 700 }], a.estado);
    expect(instantaneaDe(b.estado).reels).toEqual([{ id: "reel-1", titulo: "Idea", url: "https://x/r.mp4", duracionMs: 9000, texto: "Hola." }]);
  });

  it("sin sala el reel queda local; si la subida falla queda en el estudio y se avisa", () => {
    const local = correr([{ tipo: "sesion/iniciada", id: "v", codigo: null }, { tipo: "reel/cortado", reel }]);
    expect(local.estado.reels[0].estado).toBe("local");
    expect(tipos(local.efectos)).not.toContain("subir-reel");

    const fallo = correr([EN_VIVO, { tipo: "reel/cortado", reel }, { tipo: "reel/subida-fallo", id: "reel-1", error: "413" }]);
    expect(fallo.estado.reels[0].estado).toBe("sin-subir");
    expect(fallo.estado.registro.at(-1)?.tipo).toBe("error");
  });

  it("no duplica un reel que llega dos veces", () => {
    expect(correr([EN_VIVO, { tipo: "reel/cortado", reel }, { tipo: "reel/cortado", reel }]).estado.reels).toHaveLength(1);
  });

  it("la instantánea refleja la charla: en vivo, tablero y subtítulos", () => {
    const { estado } = correr([EN_VIVO, frase(0, 6, "Hola a todos."), leyo(), { tipo: "voz/parcial", texto: "y ahora" }]);
    const foto = instantaneaDe(estado);
    expect(foto.estado).toEqual({ vivo: true, inicio: 1000 });
    expect(foto.lienzo?.orden).toEqual(["s1"]);
    expect(foto.sub).toEqual({ parcial: "y ahora", final: "Hola a todos." });
  });

  it("el registro no crece sin límite", () => {
    const notas: EventoSesion[] = Array.from({ length: 200 }, (_, i) => ({ tipo: "registro/nota", texto: `n${i}` }));
    const { estado } = correr(notas);
    expect(estado.registro).toHaveLength(80);
    expect(estado.registro.at(-1)).toMatchObject({ texto: "n199", n: 200 });
  });
});
