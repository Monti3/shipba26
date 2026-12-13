"use client";

import type { Puertos } from "../puertos";
import { crearCanalEmisorSupabase } from "./canal-supabase";
import { crearClipsSupabase } from "./clips-supabase";
import { crearGrabadorNavegador } from "./grabador-navegador";
import { crearMotorHttp, crearMotorSimulado } from "./motor-http";
import { azarDelSistema, relojDelSistema } from "./reloj";
import { crearVozNavegador } from "./voz-navegador";

export * from "./canal-presentacion";
export * from "./canal-supabase";
export * from "./charlas-supabase";
export * from "./clips-supabase";
export * from "./grabador-navegador";
export * from "./miniatura-navegador";
export * from "./motor-http";
export * from "./pantallas";
export * from "./reloj";
export * from "./voz-elevenlabs";
export * from "./voz-navegador";

/**
 * Los puertos de producción, todos juntos: navegador + rutas /api + Supabase.
 * `stream` presta la cámara ya abierta; `titulo` es lo que se anuncia en el vestíbulo.
 */
export function puertosDelNavegador(opciones: { stream: () => MediaStream | null; titulo?: () => string }): Puertos {
  return {
    voz: crearVozNavegador(),
    motores: { ia: crearMotorHttp(), simulado: crearMotorSimulado() },
    canal: crearCanalEmisorSupabase(opciones.titulo),
    clips: crearClipsSupabase(),
    grabador: crearGrabadorNavegador(opciones.stream),
    reloj: relojDelSistema,
    azar: azarDelSistema,
  };
}
