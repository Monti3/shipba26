"use client";

import { useCharlas } from "./CharlasContexto";

/**
 * La píldora de arriba del título. Dice algo cierto: si hay charlas saliendo ahora, cuántas
 * (con el punto coral); si no, de dónde sale esto y a dónde mirar.
 */
export function Anuncio() {
  const { charlas } = useCharlas();
  const n = charlas.length;
  const vivo = n > 0;
  return (
    <a
      href={vivo ? "#en-vivo" : "#demo"}
      className="group inline-flex h-9 items-center gap-3 rounded-full border border-linea pr-3.5 pl-1.5 text-[13px] font-normal text-tinta-2 transition-colors hover:border-linea-2"
    >
      <span className="flex h-6 items-center gap-1.5 rounded-full bg-white/[0.09] px-2.5 text-tinta">
        {vivo && <span className="punto-vivo" data-late />}
        {vivo ? "En vivo" : "Ship BA 2026"}
      </span>
      <span className={vivo ? undefined : "max-sm:hidden"}>{vivo ? (n === 1 ? "1 charla ahora" : `${n} charlas ahora`) : "Slides que se escriben mientras hablás"}</span>
      <span className="flex items-center gap-1 text-tinta">
        {vivo ? "Entrar" : "Ver la demo"}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="transition-transform group-hover:translate-x-0.5">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </span>
    </a>
  );
}
