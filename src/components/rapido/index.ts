// Punto de entrada del carril rápido: componente + API de extensión.
export { CarrilRapido, type CarrilRapidoProps } from "./CarrilRapido";
export { registrarPieza, obtenerPieza, piezasRegistradas, type DefPieza, type PropsPieza } from "./piezas";
export { useDibujado, useLatencia, firmaDe, textoLatencia } from "./latencia";
export { Cuenta } from "./Cuenta";
export { Dato, textoMagnitud } from "./piezas-nucleo";
export { registrarDetector, extraer, type EscenaBase, type ContextoDeteccion } from "@/lib/rapido/extraer";
export { leerNumero } from "@/lib/rapido/extraer";
export type * from "@/lib/rapido/detectores";
