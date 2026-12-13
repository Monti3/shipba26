"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Marca } from "@/components/home/Marca";
import { Inicio, Perfil, Reel, Slide } from "@/design/icons";

/** Teclado de cinco letras: «entrar con código». Misma grilla y trazo que `src/design/icons.tsx`. */
const Codigo = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="7" width="18" height="10" rx="3" />
    <path d="M7.5 12h.01M12 12h.01M16.5 12h.01" strokeWidth={2.2} />
  </svg>
);

type Item = { href: string; txt: string; corto?: string; icono: ReactNode; activo: (ruta: string) => boolean };

const ITEMS: Item[] = [
  { href: "/", txt: "Inicio", icono: <Inicio size={22} />, activo: () => false },
  { href: "/reels", txt: "Reels", icono: <Reel size={22} />, activo: (r) => r.startsWith("/reels") },
  { href: "/charlas", txt: "Charlas", icono: <Slide size={22} />, activo: (r) => r.startsWith("/charlas") || r.startsWith("/c/") },
  { href: "/#entrar", txt: "Entrar con código", corto: "Código", icono: <Codigo size={22} />, activo: () => false },
  { href: "/entrar", txt: "Cuenta", icono: <Perfil size={22} />, activo: (r) => r.startsWith("/entrar") },
];

/**
 * Navegación del oyente, solo en las rutas de consumo (reels, charlas, una charla).
 * Celular: barra inferior fija, cinco destinos. PC: barra superior con la marca.
 * Negro liso con una línea fina: no es cristal porque lo de atrás es la página, no contenido vivo.
 *
 * La ruta se lee dentro de un <Suspense>: en las páginas dinámicas (/c/[id], /reels/[id]) la barra
 * sale en el HTML inicial sin destino marcado y se marca al hidratar.
 */
export function NavOyente() {
  return (
    <Suspense fallback={<Barras ruta="" />}>
      <ConRuta />
    </Suspense>
  );
}

function ConRuta() {
  return <Barras ruta={usePathname()} />;
}

function Barras({ ruta }: { ruta: string }) {
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 hidden h-14 border-b border-linea bg-noche md:block">
        <nav aria-label="Principal" className="mx-auto flex h-full max-w-[1440px] items-center gap-8 px-10">
          <Marca />
          <ul className="flex items-center gap-7 text-[14px] font-normal text-tinta-2">
            {ITEMS.slice(1, 3).map((i) => (
              <li key={i.href}>
                <Link href={i.href} aria-current={i.activo(ruta) ? "page" : undefined} className="transition-colors hover:text-tinta aria-[current]:text-tinta">
                  {i.txt}
                </Link>
              </li>
            ))}
          </ul>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/#entrar" className="boton boton-ch">
              Entrar con código
            </Link>
            <Link href="/entrar" className="boton-primario boton-ch">
              Cuenta
            </Link>
          </div>
        </nav>
      </header>

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-linea bg-noche pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="mx-auto grid h-14 max-w-[520px] grid-cols-5">
          {ITEMS.map((i) => {
            const activo = i.activo(ruta);
            return (
              <li key={i.href}>
                <Link
                  href={i.href}
                  aria-current={activo ? "page" : undefined}
                  aria-label={i.txt}
                  className={`flex h-full flex-col items-center justify-center gap-[3px] transition-colors ${activo ? "text-tinta" : "text-tinta-3"}`}
                >
                  {i.icono}
                  <span className={`text-[10.5px] leading-none tracking-[0.01em] ${activo ? "font-medium" : "font-normal"}`}>{i.corto ?? i.txt}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
