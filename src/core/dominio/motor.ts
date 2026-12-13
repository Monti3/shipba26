import { z } from "zod";
import { POLITICA_ESTUDIO, POLITICA_LEGADA, POLITICA_V2, type PoliticaLienzo } from "./politica";

/**
 * Qué motor corre en esta pestaña. Una sola decisión por sesión, tomada de la URL al montar:
 * - v1:     /vivo sin parámetros. Estudio: sin capacidad visual, prompts de siempre y slides que crecen con ritmo (POLITICA_ESTUDIO).
 * - escena: /vivo?escena=1. Pruebas de Codex (mundo 3D + mapa) con la política legada.
 * - v2:     /vivo?motor=v2. Estudio EN VIVO con el motor V2: escena de Codex + política de Mateo +
 *           transición editorial (paginar no corta reels). Transmite, graba y publica como V1.
 *           Con &ensayo=1 abre el laboratorio (YouTube, A/B con V1), que nunca transmite.
 *
 * El modo NO da permisos: el rol (estudio/público) lo decide la cookie firmada en src/proxy.ts.
 */
export const MODOS_MOTOR = ["v1", "escena", "v2"] as const;
export const ModoMotorSchema = z.enum(MODOS_MOTOR);
export type ModoMotor = z.infer<typeof ModoMotorSchema>;

/**
 * El motor V2 queda apagado para la demo: ni `?motor=v2` ni el ensayo se abren y la preparación
 * no muestra el selector. Para volver a prenderlo, pasar a `true`.
 */
export const V2_VISIBLE = false;

export function modoMotorDesde(busqueda: string | URLSearchParams | null | undefined): ModoMotor {
  const q = typeof busqueda === "string" || !busqueda ? new URLSearchParams(busqueda ?? "") : busqueda;
  if (q.get("motor") === "v2") return "v2";
  if (q.get("escena") === "1") return "escena";
  return "v1";
}

/** /vivo?motor=v2&ensayo=1: laboratorio de ensayo (YouTube por pestaña, comparación con V1). */
export function esEnsayo(busqueda: string | URLSearchParams | null | undefined): boolean {
  const q = typeof busqueda === "string" || !busqueda ? new URLSearchParams(busqueda ?? "") : busqueda;
  return q.get("motor") === "v2" && q.get("ensayo") === "1";
}

/** El modo pide la capacidad visual (foto del mundo en /api/decidir y el esquema con `visual`). */
export const usaEscena = (m: ModoMotor) => m !== "v1";

export const politicaDe = (m: ModoMotor): PoliticaLienzo => 
  m === "v2" ? POLITICA_V2 : m === "v1" ? POLITICA_ESTUDIO : POLITICA_LEGADA;

/** Calentamiento: la misma decisión viaja al servidor; V1 pega a la ruta de siempre. */
export function rutaCalentar(m: ModoMotor): string {
  return m === "v2" ? "/api/calentar?motor=v2" : m === "escena" ? "/api/calentar?escena=1" : "/api/calentar";
}

/** Lo que agrega el modo al cuerpo de /api/decidir. V1 no agrega nada (el pedido queda idéntico). */
export function camposDecidir(m: ModoMotor): { motor?: "v2" } {
  return m === "v2" ? { motor: "v2" } : {};
}

/** Lado servidor: qué juego de prompt y esquema usar. Sin foto del mundo no hay escena, aunque pidan V2. */
export function juegoDelDirector(entrada: { escena?: unknown; motor?: string | null }): "clasico" | "visual" | "v2" {
  if (!entrada.escena) return "clasico";
  return entrada.motor === "v2" ? "v2" : "visual";
}
