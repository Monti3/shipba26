import { describe, expect, it } from "vitest";
import { lectura } from "../pruebas/fabricas";
import { BRIEF_POR_DEFECTO } from "./brief";
import { aplicarLectura } from "./lienzo";
import {
  aMensaje,
  esquemaPantallas,
  leerMensaje,
  navegar,
  nombrePantalla,
  pantallaSugerida,
  posicion,
  slideProyectada,
  type Pantalla,
} from "./presentacion";
import { lienzoVacio, type EstadoLienzo } from "./slide";
import { inicioVisual } from "./visual";

/** Charla con `n` ideas, una slide por idea; la última es la que se está explicando. */
function charla(n: number): EstadoLienzo {
  let l = lienzoVacio();
  for (let i = 0; i < n; i++) l = aplicarLectura(l, lectura({ tema: `Tema ${i}`, titulo: `Idea ${i}`, confianza: 0.9 }), i * 1000, "…").estado;
  return l;
}

const pantalla = (cambio: Partial<Pantalla>): Pantalla => ({
  id: "p",
  etiqueta: "",
  izquierda: 0,
  arriba: 0,
  ancho: 1920,
  alto: 1080,
  principal: false,
  interna: false,
  actual: false,
  ...cambio,
});

describe("modo presentación · qué se proyecta", () => {
  it("sin nada fijado, proyecta la slide que explica el speaker", () => {
    const l = charla(3);
    expect(slideProyectada(l, null)).toBe(l.actual);
    expect(posicion(l, null)).toEqual({ n: 3, total: 3, enVivo: true });
  });

  it("← va hacia atrás y → vuelve hasta el vivo", () => {
    const l = charla(3);
    const [a, b] = l.orden;
    const una = navegar(l, null, "anterior");
    expect(una).toBe(b);
    const dos = navegar(l, una, "anterior");
    expect(dos).toBe(a);
    expect(navegar(l, dos, "anterior")).toBe(a); // tope en la primera
    expect(posicion(l, dos)).toEqual({ n: 1, total: 3, enVivo: false });
    expect(navegar(l, dos, "siguiente")).toBe(b);
    expect(navegar(l, b, "siguiente")).toBeNull(); // llegó a la del vivo: vuelve a seguir la charla
  });

  it("si la charla avanza mientras se mira una vieja, la vieja queda fija", () => {
    let l = charla(2);
    const fijada = navegar(l, null, "anterior");
    l = aplicarLectura(l, lectura({ tema: "Nuevo", titulo: "Otra idea", confianza: 0.9 }), 9000, "…").estado;
    expect(slideProyectada(l, fijada)).toBe(fijada);
    expect(navegar(l, fijada, "vivo")).toBeNull();
  });

  it("una fijada que ya no existe cae al vivo", () => {
    const l = charla(2);
    expect(slideProyectada(l, "no-existe")).toBe(l.actual);
  });

  it("sin slides no hay a dónde ir", () => {
    expect(navegar(lienzoVacio(), null, "anterior")).toBeNull();
    expect(posicion(lienzoVacio(), null)).toBeNull();
  });
});

describe("modo presentación · pantallas", () => {
  it("propone una externa, nunca la del estudio", () => {
    const notebook = pantalla({ id: "a", interna: true, actual: true, principal: true, ancho: 1512, alto: 982 });
    const proyector = pantalla({ id: "b", izquierda: 1512, ancho: 1280, alto: 720 });
    const monitor = pantalla({ id: "c", izquierda: -2560, ancho: 2560, alto: 1440 });
    expect(pantallaSugerida([notebook, proyector, monitor])?.id).toBe("c");
    expect(pantallaSugerida([notebook, proyector])?.id).toBe("b");
    expect(pantallaSugerida([notebook])).toBeNull();
  });

  it("prefiere externa antes que el notebook aunque sea más chica", () => {
    const estudio = pantalla({ id: "a", actual: true, ancho: 3840, alto: 2160 });
    const notebook = pantalla({ id: "b", interna: true, ancho: 3024, alto: 1964 });
    const proyector = pantalla({ id: "c", ancho: 1024, alto: 768 });
    expect(pantallaSugerida([estudio, notebook, proyector])?.id).toBe("c");
  });

  it("nombra las pantallas sin etiqueta", () => {
    expect(nombrePantalla(pantalla({ etiqueta: "DELL U2720Q" }), 0)).toBe("DELL U2720Q");
    expect(nombrePantalla(pantalla({ interna: true }), 0)).toBe("Pantalla del notebook");
    expect(nombrePantalla(pantalla({}), 1)).toBe("Pantalla 2");
  });

  it("el esquema respeta la disposición real", () => {
    const { cajas, alto } = esquemaPantallas([
      pantalla({ id: "a", izquierda: 0, ancho: 1000, alto: 500 }),
      pantalla({ id: "b", izquierda: 1000, arriba: 100, ancho: 1000, alto: 500 }),
    ]);
    expect(cajas).toEqual([
      { id: "a", x: 0, y: 0, w: 0.5, h: 0.25 },
      { id: "b", x: 0.5, y: 0.05, w: 0.5, h: 0.25 },
    ]);
    expect(alto).toBeCloseTo(0.3);
  });
});

describe("modo presentación · mensajes", () => {
  it("una foto sobrevive el viaje entre ventanas", () => {
    const m = aMensaje({
      tipo: "foto",
      foto: { lienzo: charla(2), paleta: BRIEF_POR_DEFECTO.paleta, fijada: null, codigo: "KQXTR", qr: false, vivo: true, baseV2: true },
    });
    expect(leerMensaje(structuredClone(m))).toEqual(m);
  });

  it("con el motor V2 viaja la escena viva", () => {
    const visual = { ...inicioVisual(7), plano: "canal" as const, rev: 3 };
    const foto = { lienzo: lienzoVacio(), paleta: BRIEF_POR_DEFECTO.paleta, fijada: null, codigo: null, qr: false, vivo: true, visual };
    const m = aMensaje({ tipo: "foto", foto });
    expect(leerMensaje(structuredClone(m))).toEqual(m);
    // Una escena inválida no entra: la proyección sigue con la foto anterior.
    expect(leerMensaje({ ...m, foto: { ...foto, visual: { ...visual, capas: 99 } } })).toBeNull();
  });

  it("descarta lo que no es suyo", () => {
    expect(leerMensaje({ tipo: "foto" })).toBeNull();
    expect(leerMensaje({ v: 99, tipo: "fin" })).toBeNull();
    expect(leerMensaje("hola")).toBeNull();
    expect(leerMensaje(aMensaje({ tipo: "navegar", hacia: "anterior" }))).toEqual({ v: 1, tipo: "navegar", hacia: "anterior" });
  });
});
