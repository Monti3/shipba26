"use client";

import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";

/**
 * El estudio arranca de cero en cada visita.
 *
 * Con `cacheComponents`, Next 16 no desmonta una ruta al salir con un link: la esconde con
 * <Activity> y, al volver, la muestra con TODO su estado de React (hasta 3 rutas). Para /vivo eso
 * era el bug «termino una charla, vuelvo al inicio, toco "Dar una charla" y me aparece la
 * anterior»: la fase «cierre», el tablero y los reels seguían ahí, con la cámara ya apagada.
 *
 * Una charla no es un borrador que convenga conservar: al esconderse la ruta (o desmontarse) se
 * cambia la `key`, y React descarta lo de adentro (la decisión de motor y el estudio o el ensayo)
 * y monta uno nuevo. Lo escondido no corre efectos, así que no pide cámara ni abre canales hasta
 * que se lo vuelve a mirar. Ver node_modules/next/dist/docs/app/guides/preserving-ui-state.md.
 */
export function EstudioFresco({ children }: { children: ReactNode }) {
  const [visita, setVisita] = useState(0);
  useLayoutEffect(() => () => setVisita((v) => v + 1), []);
  return <Fragment key={visita}>{children}</Fragment>;
}
