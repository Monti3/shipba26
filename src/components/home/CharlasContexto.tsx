"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useCharlasEnVivo } from "./useCharlasEnVivo";

type Valor = ReturnType<typeof useCharlasEnVivo>;
const Contexto = createContext<Valor>({ charlas: [], estado: "apagado" });

/** Una sola suscripción al vestíbulo para todo el inicio (la barra y la lista leen de acá). */
export function CharlasProveedor({ children }: { children: ReactNode }) {
  return <Contexto.Provider value={useCharlasEnVivo()}>{children}</Contexto.Provider>;
}

export const useCharlas = () => useContext(Contexto);
