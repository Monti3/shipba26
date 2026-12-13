import type * as LibBrief from "@/lib/brief";
import type * as LibLienzo from "@/lib/lienzo";
import type * as LibPublico from "@/lib/publico";
import type * as LibSegmento from "@/lib/segmento";
import type * as Core from "../dominio";

/**
 * Alarma de deriva. Mientras dure la migración conviven los tipos viejos (src/lib) y los
 * contratos del core. Este archivo NO corre: solo compila si cada par es intercambiable.
 * Si `pnpm typecheck` falla acá, alguien cambió un tipo de src/lib: llevá el cambio al
 * contrato del core (src/core/dominio) en el mismo commit.
 * Se borra cuando src/lib reexporte del core (paso 1 del plan de migración).
 */
type Igual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const CONTRATOS_COMPATIBLES: [
  Igual<Core.Segmento, LibSegmento.Segmento>,
  Igual<Core.Brief, LibBrief.Brief>,
  Igual<Core.Lectura, LibLienzo.Lectura>,
  Igual<Core.Slide, LibLienzo.Slide>,
  Igual<Core.EstadoLienzo, LibLienzo.EstadoLienzo>,
  Igual<Core.SlidePublica, LibPublico.SlidePublica>,
  Igual<Core.LienzoPublico, LibPublico.LienzoPublico>,
  Igual<Core.ReelPublico, LibPublico.ReelPublico>,
  Igual<Core.EstadoCharla, LibPublico.EstadoCharla>,
  Igual<Core.Subtitulo, LibPublico.Subtitulo>,
  Igual<Core.Instantanea, LibPublico.Instantanea>,
] = [true, true, true, true, true, true, true, true, true, true, true];
