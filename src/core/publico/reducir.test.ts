import { describe, expect, it } from "vitest";
import { BRIEF_POR_DEFECTO } from "../dominio/brief";
import { aplicarLectura } from "../dominio/lienzo";
import { lienzoPublico } from "../dominio/protocolo";
import { lienzoVacio } from "../dominio/slide";
import { lectura } from "../pruebas/fabricas";
import { espectadorInicial, reducirEspectador, slideEnPantalla, type EventoEspectador } from "./reducir";

const correr = (eventos: EventoEspectador[]) => eventos.reduce(reducirEspectador, espectadorInicial());
const dos = aplicarLectura(aplicarLectura(lienzoVacio(), lectura(), 0, "").estado, lectura({ titulo: "Dos" }), 1, "").estado;
const lienzo = lienzoPublico(dos, BRIEF_POR_DEFECTO.paleta);

describe("vista del público", () => {
  it("si nadie contesta queda esperando; cuando llega algo, conectado", () => {
    const esperando = correr([{ tipo: "canal", conexion: "esperando" }]);
    expect(esperando.conexion).toBe("esperando");
    const conectado = correr([{ tipo: "canal", conexion: "esperando" }, { tipo: "recibido", evento: { tipo: "estado", estado: { vivo: true, inicio: 5 } } }]);
    expect(conectado).toMatchObject({ conexion: "conectado", estado: { vivo: true, inicio: 5 } });
  });

  it("el vencimiento de espera no pisa una conexión que ya recibió datos", () => {
    const e = correr([{ tipo: "recibido", evento: { tipo: "lienzo", lienzo } }, { tipo: "canal", conexion: "esperando" }]);
    expect(e.conexion).toBe("conectado");
  });

  it("la instantánea reemplaza todo; los reels nuevos van primero y sin duplicar", () => {
    const reel = (id: string, titulo = id) => ({ id, titulo, url: "u", duracionMs: 1, texto: "" });
    const e = correr([
      { tipo: "recibido", evento: { tipo: "instantanea", instantanea: { estado: { vivo: true, inicio: 1 }, lienzo, reels: [reel("a")], sub: { parcial: "", final: "" } } } },
      { tipo: "recibido", evento: { tipo: "reel", reel: reel("b") } },
      { tipo: "recibido", evento: { tipo: "reel", reel: reel("a", "a corregido") } },
    ]);
    expect(e.reels.map((r) => r.titulo)).toEqual(["a corregido", "b"]);
    expect(e.lienzo?.orden).toEqual(["s1", "s2"]);
  });

  it("muestra la slide del speaker salvo que el espectador elija otra", () => {
    const e = correr([{ tipo: "recibido", evento: { tipo: "lienzo", lienzo } }]);
    expect(slideEnPantalla(e, null)).toMatchObject({ slide: { id: "s2" }, siguiendo: true });
    expect(slideEnPantalla(e, "s1")).toMatchObject({ slide: { id: "s1" }, siguiendo: false });
    expect(slideEnPantalla(e, "no-existe").slide?.id).toBe("s2");
    expect(slideEnPantalla(espectadorInicial(), null).slide).toBeNull();
  });
});
