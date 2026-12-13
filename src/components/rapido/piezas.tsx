"use client";

/**
 * Registro de piezas visuales del carril rápido.
 *
 * Una pieza = un tipo de escena (ver EscenaBase en src/lib/rapido/extraer.ts)
 * + el componente que la dibuja. Para sumar una pieza nueva (Monto,
 * Proporción, Variación…) sin tocar el núcleo:
 *
 *   registrarDetector((ctx) => { ...ctx.escenas.push({ tipo: "variacion", id, fin, ... }) });
 *   registrarPieza({ tipo: "variacion", nombre: "Variación", Componente, resumen });
 *
 * Las piezas leen su escena por props y miden su latencia con useDibujado().
 */

import type { ComponentType } from "react";
import type { EscenaBase } from "@/lib/rapido/extraer";

export type PropsPieza<E extends EscenaBase = EscenaBase> = {
  escena: E;
  /** Es lo último dicho (las persistentes se montan igual cuando no lo son). */
  enFoco: boolean;
};

export type DefPieza<E extends EscenaBase = EscenaBase> = {
  tipo: string;
  /** Nombre del catálogo («Cifra grande», «Globo»…). */
  nombre: string;
  Componente: ComponentType<PropsPieza<E>>;
  /** Una línea para la pila de escenas anteriores. */
  resumen: (escena: E) => string;
  /**
   * Queda montada siempre (p. ej. el globo: crear el contexto WebGL tarda,
   * así que se calienta antes de que se nombre el primer lugar). Recibe
   * `vacia` hasta que haya una escena de su tipo.
   */
  persistente?: { vacia: E };
};

const REGISTRO = new Map<string, DefPieza>();

export function registrarPieza<E extends EscenaBase>(def: DefPieza<E>): void {
  REGISTRO.set(def.tipo, def as unknown as DefPieza);
}

export function obtenerPieza(tipo: string): DefPieza | undefined {
  return REGISTRO.get(tipo);
}

export function piezasRegistradas(): DefPieza[] {
  return [...REGISTRO.values()];
}
