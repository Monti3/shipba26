"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { salir, useCuenta } from "@/lib/db/cuenta";

/**
 * Menú de cuenta de la barra. Sin cuenta: «Ingresar». Con cuenta: la inicial, y adentro
 * «Mis charlas» y «Salir». `lista` lo dibuja como renglones (menú del celular).
 */
export function MenuCuenta({ lista = false, alNavegar }: { lista?: boolean; alNavegar?: () => void }) {
  const cuenta = useCuenta();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  // Si la ruta se esconde (Activity), el menú no vuelve abierto.
  useLayoutEffect(() => () => setAbierto(false), []);
  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("pointerdown", afuera);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("pointerdown", afuera);
      window.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  const cerrarSesion = () => {
    setAbierto(false);
    alNavegar?.();
    void salir();
  };

  if (lista) {
    if (cuenta.estado === "cargando") return null;
    if (cuenta.estado === "anonima")
      return (
        <li className="border-b border-linea">
          <Link href="/entrar" onClick={alNavegar} className="block py-5">
            Ingresar a mi cuenta
          </Link>
        </li>
      );
    return (
      <>
        <li className="border-b border-linea">
          <Link href="/mis-charlas" onClick={alNavegar} className="flex items-baseline justify-between gap-4 py-5">
            Mis charlas
            <span className="dato truncate text-tinta-3">{cuenta.nombre}</span>
          </Link>
        </li>
        <li className="border-b border-linea">
          <button type="button" onClick={cerrarSesion} className="block w-full py-5 text-left text-tinta-2">
            Salir de la cuenta
          </button>
        </li>
      </>
    );
  }

  // Mientras carga se reserva el lugar: la barra no salta cuando aparece.
  if (cuenta.estado === "cargando") return <span className="size-9" aria-hidden />;
  if (cuenta.estado === "anonima")
    return (
      <Link href="/entrar" className="boton-fantasma boton-ch">
        Ingresar
      </Link>
    );

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={`Cuenta de ${cuenta.nombre}`}
        onClick={() => setAbierto((a) => !a)}
        className="boton boton-ch boton-icono text-[14px] font-medium uppercase"
      >
        {cuenta.nombre.trim().charAt(0) || "·"}
      </button>
      {abierto && (
        <div role="menu" className="plano absolute top-[calc(100%+10px)] right-0 z-50 w-[248px] rounded-[20px] p-2 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.9)]">
          <div className="px-3 pt-2.5 pb-3">
            <p className="truncate text-[15px] font-medium text-tinta">{cuenta.nombre}</p>
            <p className="mt-0.5 truncate text-[13px] text-tinta-3">{cuenta.email}</p>
          </div>
          <div className="border-t border-linea pt-1.5">
            <Link role="menuitem" href="/mis-charlas" onClick={() => setAbierto(false)} className="flex h-10 items-center rounded-xl px-3 text-[15px] text-tinta transition-colors hover:bg-white/8">
              Mis charlas
            </Link>
            <Link role="menuitem" href="/vivo" onClick={() => setAbierto(false)} className="flex h-10 items-center rounded-xl px-3 text-[15px] text-tinta transition-colors hover:bg-white/8">
              Dar una charla
            </Link>
            <button role="menuitem" type="button" onClick={cerrarSesion} className="flex h-10 w-full items-center rounded-xl px-3 text-left text-[15px] text-tinta-2 transition-colors hover:bg-white/8 hover:text-tinta">
              Salir
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
