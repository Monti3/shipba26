import type { Brief } from "../dominio/brief";
import type { Lectura } from "../dominio/lectura";
import type { ReelCortado } from "../dominio/reel";
import type { Segmento } from "../dominio/segmento";
import type { Modo } from "../dominio/sesion";
import type { ConexionPublico } from "./estado";

/**
 * Todo lo que le puede PASAR a una sesión. Los eventos cuentan hechos («llegó una frase»,
 * «el motor contestó»); las decisiones las toma el reductor.
 * Son datos planos: se pueden registrar y volver a pasar para reproducir un bug.
 */
export type EventoSesion =
  /* ciclo de vida */
  | { tipo: "sesion/iniciada"; id: string; codigo: string | null }
  | { tipo: "sesion/terminada" }
  /** Vuelve a cero (otra charla grabada en el laboratorio). Conserva brief y modo. */
  | { tipo: "sesion/reiniciada" }
  | { tipo: "brief/cambiado"; brief: Brief }
  | { tipo: "modo/cambiado"; modo: Modo }
  /* voz */
  | { tipo: "voz/parcial"; texto: string }
  | { tipo: "voz/final"; segmento: Segmento }
  | { tipo: "voz/error"; mensaje: string }
  /** No hay más charla (terminó el audio grabado): leer lo que falte. */
  | { tipo: "voz/fin" }
  /* motor: director */
  | { tipo: "motor/lectura"; generacion: number; lectura: Lectura; tMs: number; ventana: string; ms: number }
  | { tipo: "motor/lectura-fallo"; generacion: number; error: string }
  /* motor: slide rica */
  | { tipo: "rica/parcial"; id: string; version: number; texto: string }
  | { tipo: "rica/generada"; id: string; version: number; html: string; ms: number }
  | { tipo: "rica/lista"; id: string; version: number }
  /** `generacion`: falló el motor · `slide`: el iframe avisó un error · `vencimiento`: nunca avisó. */
  | { tipo: "rica/fallo"; id: string; version: number; error: string; origen: "generacion" | "slide" | "vencimiento" }
  /* reels */
  | { tipo: "reel/cortado"; reel: ReelCortado }
  | { tipo: "reel/subido"; id: string; url: string; ms: number }
  | { tipo: "reel/subida-fallo"; id: string; error: string }
  /* público */
  | { tipo: "publico/conexion"; conexion: ConexionPublico }
  | { tipo: "registro/nota"; texto: string; nivel?: "info" | "error" };

/**
 * Lo que el reductor pide que se haga afuera. El orquestador los ejecuta contra los puertos
 * y devuelve el resultado como un evento nuevo.
 */
export type EfectoSesion =
  | { tipo: "leer"; generacion: number; tMs: number; ventana: string; nuevo: string; segundos: number }
  | { tipo: "generar-rica"; id: string; version: number; reintento: { error: string; codigo: string | null } | null }
  /** Si en `ms` la slide no avisó «listo», despachar rica/fallo con origen `vencimiento`. */
  | { tipo: "vigilar-prueba"; id: string; version: number; ms: number }
  /** Abortar generaciones y vigilancias en curso (reinicio). */
  | { tipo: "cancelar-ricas" }
  | { tipo: "cortar-reel"; titulo: string }
  | { tipo: "subir-reel"; id: string };
