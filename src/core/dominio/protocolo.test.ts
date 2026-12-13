import { describe, expect, it } from "vitest";
import { lecturaRica } from "../pruebas/fabricas";
import { BRIEF_POR_DEFECTO } from "./brief";
import { actualizarRica, aplicarLectura } from "./lienzo";
import { aCable, deCable, lienzoPublico, VERSION_PROTOCOLO, type EventoPublico } from "./protocolo";
import { lienzoVacio } from "./slide";

const paleta = BRIEF_POR_DEFECTO.paleta;
const tablero = () => aplicarLectura(lienzoVacio(), lecturaRica(), 0, "charla").estado;

describe("protocolo público", () => {
  it("cada evento sobrevive ida y vuelta por el cable", () => {
    const lienzo = lienzoPublico(tablero(), paleta);
    const eventos: EventoPublico[] = [
      { tipo: "estado", estado: { vivo: true, inicio: 123 } },
      { tipo: "lienzo", lienzo },
      { tipo: "subtitulo", subtitulo: { parcial: "ho", final: "Hola." } },
      { tipo: "reel", reel: { id: "reel-1", titulo: "Idea", url: "https://x/y.mp4", duracionMs: 9000, texto: "Hola." } },
      { tipo: "instantanea", instantanea: { estado: { vivo: true, inicio: 1 }, lienzo, reels: [], sub: { parcial: "", final: "" } } },
      { tipo: "hola" },
    ];
    for (const e of eventos) {
      const m = aCable(e);
      expect(m.payload.v).toBe(VERSION_PROTOCOLO);
      expect(deCable(m.event, JSON.parse(JSON.stringify(m.payload)))).toEqual({ ok: true, evento: e, v: VERSION_PROTOCOLO });
    }
  });

  it("acepta mensajes históricos sin versión (v0)", () => {
    const d = deCable("sub", { parcial: "a", final: "b" });
    expect(d).toEqual({ ok: true, v: 0, evento: { tipo: "subtitulo", subtitulo: { parcial: "a", final: "b" } } });
    // Una instantánea vieja puede no traer reels ni subtítulos.
    const foto = deCable("instantanea", { estado: { vivo: false, inicio: null }, lienzo: null });
    expect(foto.ok && foto.evento.tipo === "instantanea" && foto.evento.instantanea.reels).toEqual([]);
  });

  it("avisa cuando el emisor habla una versión más nueva", () => {
    expect(deCable("estado", { vivo: true, inicio: 1, v: VERSION_PROTOCOLO + 1 })).toMatchObject({ ok: false, motivo: "version" });
  });

  it("no tira con basura: la informa", () => {
    expect(deCable("estado", { vivo: "sí" })).toMatchObject({ ok: false, motivo: "invalido" });
    expect(deCable("lienzo", null)).toMatchObject({ ok: false, motivo: "invalido" });
    expect(deCable("otra-cosa", {})).toMatchObject({ ok: false, motivo: "desconocido" });
  });

  it("descarta campos que no conoce (un emisor más nuevo puede sumar campos)", () => {
    const d = deCable("reel", { id: "r", titulo: "t", url: "u", duracionMs: 1, texto: "", miniatura: "nueva" });
    expect(d.ok && d.evento.tipo === "reel" && d.evento.reel).toEqual({ id: "r", titulo: "t", url: "u", duracionMs: 1, texto: "" });
  });

  it("el código de una slide rica solo sale del estudio cuando está lista", () => {
    const probando = actualizarRica(tablero(), "s1", { estado: "probando", html: "<b>x</b>", version: 1 });
    expect(lienzoPublico(probando, paleta).slides.s1.rica).toEqual({ estado: "probando", html: null, version: 1 });
    const lista = actualizarRica(probando, "s1", { estado: "lista" });
    expect(lienzoPublico(lista, paleta).slides.s1.rica.html).toBe("<b>x</b>");
    // Y no viaja nada privado del estudio.
    expect(lienzoPublico(lista, paleta).slides.s1).not.toHaveProperty("transcripcion");
  });
});
