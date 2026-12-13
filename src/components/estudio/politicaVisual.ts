"use client";

import { createContext } from "react";

/**
 * Cómo se dibuja la slide base en este árbol. Por defecto, el estudio V1 de siempre.
 * Solo el ensayo V2 (/vivo?motor=v2) provee `{ v2: true }`: bocetos y textos de Mateo (3a0c391)
 * y kit cargado desde el sitio público cuando la página corre en una preview protegida.
 */
export const PoliticaVisual = createContext<{ v2: boolean }>({ v2: false });
