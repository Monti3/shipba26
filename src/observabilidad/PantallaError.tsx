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

/** Pantalla de error: negro, texto a la izquierda, blanco para la acción. */
export function PantallaError({ error, retry, zona, titulo, texto }: Props) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    registrar({ tipo: "error", nombre: `pantalla:${zona}`, detalle: `${mensajeDe(error)}${digest ? ` [${digest}]` : ""}` });
  }, [error, digest, zona]);

  return (
    <main className="grid min-h-dvh place-items-center bg-noche px-5 py-24 text-tinta">
      <div className="w-full max-w-[560px]">
        <p className="dato text-tinta-3">Algo falló</p>
        <h1 className="mt-4 text-[clamp(36px,6vw,60px)] leading-[1] font-light tracking-[-0.05em]">
          {titulo ?? "Esta pantalla se rompió."}
        </h1>
        <p className="mt-5 text-[17px] leading-relaxed text-tinta-2">
          {texto ?? "Ya quedó registrado. Probá de nuevo: casi siempre vuelve al segundo intento."}
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => retry()} className="boton-primario h-12 px-6 text-[16px]">
            Reintentar
          </button>
          <Link href="/" className="boton h-12 px-6 text-[16px]">
            Volver al inicio
          </Link>
        </div>
        {digest && <p className="dato mt-10 text-tinta-3">Referencia {digest}</p>}
      </div>
    </main>
  );
}
