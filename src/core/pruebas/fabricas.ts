import type { Lectura } from "../dominio/lectura";
import type { Segmento } from "../dominio/segmento";

/** Datos de prueba. Solo para tests. */
export function lectura(cambio: Partial<Lectura> = {}): Lectura {
  return {
    tema: "Corazón",
    tipo: "concepto",
    accion: "nueva",
    titulo: "Qué es el corazón",
    idea: "Una bomba",
    puntos: [],
    dato: null,
    visual_rico: false,
    visual_idea: null,
    confianza: 0.5,
    ...cambio,
  };
}

export const lecturaRica = (cambio: Partial<Lectura> = {}) =>
  lectura({ tipo: "mecanismo", visual_rico: true, visual_idea: "Corazón 3D", confianza: 0.9, ...cambio });

let n = 0;
/** Segmento final que va de `desdeS` a `hastaS` segundos. */
export function segmento(desdeS: number, hastaS: number, text = "Hola a todos."): Segmento {
  return { id: `t-${++n}`, sessionId: "prueba", startMs: desdeS * 1000, endMs: hastaS * 1000, text, final: true };
}
