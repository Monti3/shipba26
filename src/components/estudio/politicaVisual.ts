"use client";

import { createContext } from "react";

/**
 * Cómo se dibuja la slide base en este árbol. Por defecto, el boceto de siempre.
 * El estudio (V1) y el ensayo V2 proveen `{ v2: true }`: bocetos y textos de Mateo (3a0c391)
 * y kit cargado desde el sitio público cuando la página corre en una preview protegida.
 */
export const PoliticaVisual = createContext<{ v2: boolean }>({ v2: false });
