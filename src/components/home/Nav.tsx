"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MenuCuenta } from "@/components/cuenta/MenuCuenta";
import { useCharlas } from "./CharlasContexto";
import { Marca } from "./Marca";

const SECCIONES = [
  { href: "#como-funciona", txt: "Cómo funciona" },
  // Lo publicado: la app del oyente.
  { href: "/reels", txt: "Reels" },
  { href: "/charlas", txt: "Charlas" },
];

/** «En vivo»: el punto es coral solo si de verdad hay una charla saliendo ahora. */
function EnVivo({ onClick }: { onClick?: () => void }) {
  const { charlas } = useCharlas();
  const n = charlas.length;
  return (
    <a href="#en-vivo" onClick={onClick} className="flex items-center gap-2 transition-colors hover:text-tinta">
      En vivo
      {n > 0 ? (
        <span className="dato flex items-center gap-1.5 text-tinta">
          <span className="punto-vivo" data-late />
          {n}
        </span>
      ) : null}
    </a>
  );
}

/** Barra del inicio: mínima, negra y sin raya. La marca a un lado; links y entradas al otro. En celular, menú. */
export function Nav() {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    const ancho = window.matchMedia("(min-width: 768px)");
    window.addEventListener("keydown", tecla);
    ancho.addEventListener("change", cerrar);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      ancho.removeEventListener("change", cerrar);
      document.documentElement.style.overflow = "";
    };
  }, [abierto]);

  return (
    <header className="fixed inset-x-0 top-0 z-40 bg-noche pt-[env(safe-area-inset-top)]">
      <nav aria-label="Principal" className="mx-auto flex h-14 max-w-[1440px] items-center gap-7 px-4 md:h-16 md:px-10">
        <Marca />

        <div className="ml-auto hidden items-center gap-7 text-[14px] font-normal text-tinta-2 md:flex">
          {SECCIONES.map((s) => (
            <Link key={s.href} href={s.href} className="transition-colors hover:text-tinta">
              {s.txt}
            </Link>
          ))}
          <EnVivo />
        </div>

        <div className="flex items-center gap-2 max-md:ml-auto">
          <a href="#entrar" onClick={cerrar} className="boton boton-ch max-md:hidden">
            Entrar con código
          </a>
          <Link href="/vivo" className="boton-primario boton-ch max-md:hidden">
            Dar una charla
          </Link>
          <span className="max-md:hidden">
            <MenuCuenta />
          </span>
          {/* En el celular la acción es entrar: dar una charla se hace desde la compu. */}
          <a href="#entrar" onClick={cerrar} className="boton-primario boton-ch md:hidden">
            Entrar
          </a>
          <button
            type="button"
            aria-expanded={abierto}
            aria-controls="menu-inicio"
            aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setAbierto((a) => !a)}
            className="boton boton-ch boton-icono md:hidden"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
              {abierto ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 8.5h16M4 15.5h16" />}
            </svg>
          </button>
        </div>
      </nav>

      {abierto && (
        <div id="menu-inicio" className="flex h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] flex-col border-t border-linea bg-noche px-4 pb-[max(env(safe-area-inset-bottom),20px)] md:hidden">
          <ul className="flex flex-col text-[22px] font-light tracking-[-0.02em] text-tinta">
            {SECCIONES.map((s) => (
              <li key={s.href} className="border-b border-linea">
                <Link href={s.href} onClick={cerrar} className="block py-5">
                  {s.txt}
                </Link>
              </li>
            ))}
            <li className="border-b border-linea py-5">
              <EnVivo onClick={cerrar} />
            </li>
            <MenuCuenta lista alNavegar={cerrar} />
          </ul>
          <div className="mt-auto flex flex-col gap-2.5">
            <a href="#entrar" onClick={cerrar} className="boton-primario boton-g w-full">
              Entrar con código
            </a>
            <Link href="/vivo" className="boton boton-g w-full">
              Dar una charla
            </Link>
            <p className="dato pt-2 text-center text-tinta-3">Dar una charla: desde la compu o el celular</p>
          </div>
        </div>
      )}
    </header>
  );
}
