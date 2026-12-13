/**
 * Core de LiveGuide. Punto de entrada único para la UI y las rutas:
 *   import { crearSesionEnVivo, LecturaSchema, type Slide } from "@/core";
 * Los adaptadores (navegador, Supabase, HTTP) se importan aparte desde "@/core/adaptadores"
 * y el hook de React desde "@/core/react", para que este índice se pueda usar en el servidor y en tests.
 */
export * from "./charlas";
export * from "./dominio";
export * from "./publico";
export * from "./puertos";
export * from "./sesion";
export * from "./store";
