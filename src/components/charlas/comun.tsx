"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CharlaGuardada } from "@/core";
import { crearRepositorioSupabase } from "@/core/adaptadores";
import { MenuCuenta } from "@/components/cuenta/MenuCuenta";
import { Marca } from "@/components/home/Marca";
import { useCuenta } from "@/lib/db/cuenta";

/** Un solo repositorio para las pantallas de «Mis charlas» (no guarda estado: habla con Supabase). */
export const repositorio = crearRepositorioSupabase();

export const COLUMNA = "mx-auto w-full max-w-[1240px] px-4 md:px-10";

/** Barra de las pantallas de la cuenta: marca, dar una charla y el menú. */
export function BarraCuenta() {
  return (
    <header className="sticky top-0 z-30 border-b border-linea bg-noche pt-[env(safe-area-inset-top)]">
      <div className={`${COLUMNA} flex h-14 items-center gap-3 md:h-16`}>
        <Marca />
        <div className="ml-auto flex items-center gap-2">
          <Link href="/vivo" className="boton boton-ch">
            Dar una charla
          </Link>
          <MenuCuenta />
        </div>
      </div>
    </header>
  );
}

/**
 * Puerta de las pantallas con cuenta. Mientras se lee la sesión no muestra nada que salte;
 * sin cuenta, explica y lleva a ingresar (y de ahí vuelve a `volverA`).
 */
export function ConCuenta({ volverA, children }: { volverA: string; children: (cuentaId: string) => ReactNode }) {
  const cuenta = useCuenta();
  if (cuenta.estado === "cargando") return <div className={`${COLUMNA} py-16`} aria-busy="true" />;
  if (cuenta.estado === "anonima")
    return (
      <main className={`${COLUMNA} py-20 md:py-28`}>
        <div className="max-w-[520px]">
          <p className="dato text-tinta-3">Tu cuenta</p>
          <h1 className="mt-4 text-[clamp(34px,5vw,52px)] leading-[1.02] font-extralight tracking-[-0.045em]">Ingresá para ver tus charlas.</h1>
          <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">Las charlas que das con tu cuenta quedan guardadas acá, con sus slides y sus reels.</p>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <Link href={`/entrar?siguiente=${encodeURIComponent(volverA)}`} className="boton-primario h-12 px-6 text-[16px]">
              Ingresar
            </Link>
            <Link href="/" className="boton h-12 px-6 text-[16px]">
              Ir al inicio
            </Link>
          </div>
        </div>
      </main>
    );
  // La key por cuenta descarta lo que había si cambia quién está adentro.
  return <div key={cuenta.id}>{children(cuenta.id)}</div>;
}

/** Estado de una charla, dicho para su dueño. Coral solo si de verdad está en vivo. */
export function EstadoDeCharla({ estado }: { estado: CharlaGuardada["estado"] }) {
  if (estado === "en_vivo")
    return (
      <span className="dato flex items-center gap-2 text-tinta">
        <span className="punto-vivo" data-late />
        En vivo
      </span>
    );
  if (estado === "publicada")
    return (
      <span className="dato flex items-center gap-2 text-tinta">
        <span className="punto" />
        Publicada
      </span>
    );
  return (
    <span className="dato flex items-center gap-2 text-tinta-2">
      <span className="punto" data-apagado />
      Sin publicar
    </span>
  );
}

const FECHA = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
export const fecha = (iso: string | null) => (iso ? FECHA.format(new Date(iso)).replace(",", " ·") : "");

/** 95 → «1 min 35 s». */
export function duracion(s: number | null): string {
  if (s == null) return "";
  if (s < 60) return `${Math.round(s)} s`;
  const min = Math.floor(s / 60);
  const resto = Math.round(s % 60);
  return resto ? `${min} min ${resto} s` : `${min} min`;
}

export const cuantos = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

/** Ancho en px de un elemento, para escalar las slides (1280×720) al lugar que tengan. */
export function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho] as const;
}
