"use client";

import Link from "next/link";
import { useEffect } from "react";
import { mensajeDe, registrar } from "./registro";

type Props = {
  error: unknown;
  retry: () => void;
  /** Dónde pasó, para el registro («app», «estudio», «publico»). */
  zona: string;
  titulo?: string;
  texto?: string;
};

/** Pantalla de error en la identidad E: noche, Geologica liviana, lima para la acción. */
export function PantallaError({ error, retry, zona, titulo, texto }: Props) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    registrar({ tipo: "error", nombre: `pantalla:${zona}`, detalle: `${mensajeDe(error)}${digest ? ` [${digest}]` : ""}` });
  }, [error, digest, zona]);

  return (
    <main className="grid min-h-dvh place-items-center bg-noche px-6 py-16 text-tinta">
      <div className="w-full max-w-[560px]">
        <p className="dato text-tinta-3">Algo falló</p>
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
            className="flex h-13 items-center rounded-full bg-lima px-6 text-base font-medium text-noche transition-transform hover:scale-[1.02]"
          >
            Reintentar
          </button>
          <Link href="/" className="flex h-13 items-center rounded-full px-5 text-tinta-2 transition-colors hover:text-tinta">
            Volver al inicio
          </Link>
        </div>
        {digest && <p className="dato mt-10 text-tinta-3">Referencia {digest}</p>}
      </div>
    </main>
  );
}
