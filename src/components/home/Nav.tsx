"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Microfono } from "@/design/icons";
import { useCharlas } from "./CharlasContexto";
import { Marca } from "./Marca";

const SECCIONES = [
  { href: "#publico", txt: "Para el público" },
  { href: "#speaker", txt: "Para quien habla" },
  { href: "#tiempo-real", txt: "Tiempo real" },
];

/** Punto de «en vivo»: coral solo si de verdad hay una charla saliendo ahora. */
function EnVivo({ onClick }: { onClick?: () => void }) {
  const { charlas } = useCharlas();
  const n = charlas.length;
  return (
    <a href="#en-vivo" onClick={onClick} className="flex items-center gap-2 transition-colors hover:text-tinta">
      <span className={`size-1.5 rounded-full ${n ? "animate-pulse bg-vivo" : "bg-tinta-3"}`} />
      En vivo
      {n > 0 && <span className="dato text-tinta">{n}</span>}
    </a>
  );
}

export function Nav() {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  return (
    <header className="fixed inset-x-0 top-0 z-40 px-3 pt-[max(env(safe-area-inset-top),12px)] md:px-6">
      {/* Un solo cristal: la barra y, en celular, el menú que se despliega dentro. */}
      <div className="glass-oscuro mx-auto max-w-[1392px] overflow-hidden rounded-[28px]">
      <nav aria-label="Principal" className="flex h-14 items-center gap-3 pr-2 pl-4 md:gap-8 md:pr-2 md:pl-6">
        <Marca />

        <div className="ml-6 hidden items-center gap-7 text-[15px] text-tinta-2 md:flex">
          <EnVivo />
          {SECCIONES.map((s) => (
            <a key={s.href} href={s.href} className="transition-colors hover:text-tinta">
              {s.txt}
            </a>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2 md:gap-6">
          <Link href="/vivo" className="hidden items-center gap-2 text-[15px] text-tinta-2 transition-colors hover:text-tinta md:flex">
            <Microfono size={18} />
            Dar una charla
          </Link>
          <a
            href="#entrar"
            onClick={cerrar}
            className="flex h-10 items-center rounded-full bg-white/10 px-4 text-[15px] font-normal text-tinta transition-colors hover:bg-white/[0.18]"
          >
            Entrar con código
          </a>
          <button
            type="button"
            aria-expanded={abierto}
            aria-controls="menu-inicio"
            aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setAbierto((a) => !a)}
            className="grid size-10 place-items-center rounded-full md:hidden"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
              {abierto ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 8.5h16M4 15.5h16" />}
            </svg>
          </button>
        </div>
      </nav>

      {abierto && (
        <div id="menu-inicio" className="border-t border-linea px-4 pb-2 md:hidden">
          <ul className="flex flex-col text-[19px] font-light text-tinta">
            <li className="border-b border-linea py-4 text-tinta">
              <EnVivo onClick={cerrar} />
            </li>
            {SECCIONES.map((s) => (
              <li key={s.href} className="border-b border-linea">
                <a href={s.href} onClick={cerrar} className="block py-4">
                  {s.txt}
                </a>
              </li>
            ))}
            <li>
              <Link href="/vivo" className="flex items-center justify-between py-4">
                Dar una charla
                <span className="dato text-tinta-3">Desde la compu</span>
              </Link>
            </li>
          </ul>
        </div>
      )}
      </div>
    </header>
  );
}
