"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { tituloDe, type ResumenDeCharla } from "@/core";
import { Chevron } from "@/design/icons";
import { BarraCuenta, COLUMNA, ConCuenta, cuantos, duracion, EstadoDeCharla, fecha, repositorio } from "./comun";

type Carga = { fase: "cargando" } | { fase: "lista"; charlas: ResumenDeCharla[] } | { fase: "error"; error: string };

/** «Mis charlas»: todo lo que el speaker dio con su cuenta, de lo más nuevo a lo más viejo. */
export function MisCharlas() {
  return (
    <div className="min-h-dvh bg-noche text-tinta">
      <BarraCuenta />
      <ConCuenta volverA="/mis-charlas">{() => <Lista />}</ConCuenta>
    </div>
  );
}

function Lista() {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });

  const leer = useCallback(() => {
    let vigente = true;
    repositorio
      .listar()
      .then((charlas) => vigente && setCarga({ fase: "lista", charlas }))
      .catch((e: Error) => vigente && setCarga({ fase: "error", error: e.message }));
    return () => {
      vigente = false;
    };
  }, []);
  // Se vuelve a leer cada vez que la pantalla se muestra (también al volver con «atrás»).
  useEffect(() => leer(), [leer]);

  return (
    <main className={`${COLUMNA} pt-10 pb-[max(env(safe-area-inset-bottom),64px)] md:pt-16`}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <p className="dato text-tinta-3">Tu cuenta</p>
          <h1 className="mt-3 text-[clamp(38px,5.6vw,68px)] leading-[1] font-extralight tracking-[-0.05em]">Mis charlas</h1>
        </div>
        {carga.fase === "lista" && carga.charlas.length > 0 && <p className="dato pb-2 text-tinta-2">{cuantos(carga.charlas.length, "charla", "charlas")}</p>}
      </div>

      <div className="mt-8 border-t border-linea md:mt-12">
        {carga.fase === "cargando" && (
          <ul aria-busy="true" aria-label="Cargando tus charlas">
            {[0, 1, 2].map((i) => (
              <li key={i} className="border-b border-linea py-6">
                <div className="h-6 w-[min(60%,340px)] animate-pulse rounded-full bg-white/8" />
                <div className="mt-3 h-3 w-[min(40%,220px)] animate-pulse rounded-full bg-white/5" />
              </li>
            ))}
          </ul>
        )}

        {carga.fase === "error" && (
          <div className="py-10">
            <p className="text-[16px] text-tinta">{carga.error}</p>
            <button
              type="button"
              onClick={() => {
                setCarga({ fase: "cargando" });
                leer();
              }}
              className="boton mt-5"
            >
              Reintentar
            </button>
          </div>
        )}

        {carga.fase === "lista" && carga.charlas.length === 0 && (
          <div className="max-w-[520px] py-12">
            <h2 className="text-[24px] leading-tight font-light tracking-[-0.03em]">Todavía no diste ninguna charla con esta cuenta.</h2>
            <p className="mt-3 text-[16px] leading-relaxed text-tinta-2">Cuando termines la primera, aparece acá con sus slides y sus reels, lista para revisar y publicar.</p>
            <Link href="/vivo" className="boton-primario mt-7 h-12 px-6 text-[16px]">
              Dar una charla
            </Link>
          </div>
        )}

        {carga.fase === "lista" && carga.charlas.length > 0 && (
          <ul>
            {carga.charlas.map((c) => (
              <li key={c.id} className="border-b border-linea">
                <Link href={`/mis-charlas/${c.id}`} className="group flex items-center gap-4 py-5 md:gap-8 md:py-6">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[20px] leading-snug font-light tracking-[-0.025em] md:text-[26px]">{tituloDe(c)}</h2>
                    <p className="dato mt-2 flex flex-wrap gap-x-3 gap-y-1 text-tinta-3">
                      <span>{fecha(c.empezoEn ?? c.creadoEn)}</span>
                      {c.duracionS != null && <span>{duracion(c.duracionS)}</span>}
                      <span>{cuantos(c.slides, "slide", "slides")}</span>
                      <span>
                        {cuantos(c.reels, "reel", "reels")}
                        {c.reelsPublicados > 0 ? ` (${c.reelsPublicados} ${c.reelsPublicados === 1 ? "publicado" : "publicados"})` : ""}
                      </span>
                    </p>
                  </div>
                  <span className="shrink-0 max-sm:hidden">
                    <EstadoDeCharla estado={c.estado} />
                  </span>
                  <span className="shrink-0 sm:hidden" aria-label={c.estado === "publicada" ? "Publicada" : c.estado === "en_vivo" ? "En vivo" : "Sin publicar"}>
                    <span className={c.estado === "en_vivo" ? "punto-vivo" : "punto"} data-apagado={c.estado === "terminada" ? "" : undefined} />
                  </span>
                  <Chevron size={18} className="shrink-0 text-tinta-3 transition-transform group-hover:translate-x-0.5 group-hover:text-tinta" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
