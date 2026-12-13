"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Ambiente } from "@/design/aura/Ambiente";
import { mensajeDe, registrar } from "./registro";

type Props = {
  error: unknown;
  retry: () => void;
  /** Dónde pasó, para el registro («app», «estudio», «publico»). */
  zona: string;
  titulo?: string;
  texto?: string;
};

/** Pantalla de error en la identidad E: noche, Geologica liviana, blanco para la acción. */
export function PantallaError({ error, retry, zona, titulo, texto }: Props) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    registrar({ tipo: "error", nombre: `pantalla:${zona}`, detalle: `${mensajeDe(error)}${digest ? ` [${digest}]` : ""}` });
  }, [error, digest, zona]);

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-noche px-4 py-16 text-tinta">
      <Ambiente seed={6.1} />
      <div className="glass relative w-full max-w-[560px] rounded-[32px] p-7 md:p-10">
        <p className="dato text-tinta-2">Algo falló</p>
        <h1 className="mt-4 text-[clamp(36px,6vw,56px)] leading-[0.95] font-extralight tracking-[-0.04em]">
          {titulo ?? "Esta pantalla se rompió."}
        </h1>
        <p className="mt-5 text-[17px] leading-relaxed text-tinta-2">
          {texto ?? "Ya quedó registrado. Probá de nuevo: casi siempre vuelve al segundo intento."}
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className="boton-primario boton-g"
          >
            Reintentar
          </button>
          <Link href="/" className="boton-fantasma boton-g px-5">
            Volver al inicio
          </Link>
        </div>
        {digest && <p className="dato mt-10 text-tinta-2">Referencia {digest}</p>}
      </div>
    </main>
  );
}
