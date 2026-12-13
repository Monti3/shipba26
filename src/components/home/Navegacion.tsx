import Link from "next/link";
import { Buscar, Crear, EnVivo, Guardar, Inicio, Microfono, Notificacion, Perfil } from "@/design/icons";
import { Marca } from "./Marca";

const links = [
  { href: "/", label: "Inicio", activo: true },
  { href: "#en-vivo", label: "En vivo", cuenta: 3 },
  { href: "#reels", label: "Reels" },
  { href: "#como-funciona", label: "Cómo funciona" },
];

/** Barra superior de escritorio: cápsula de cristal flotante. */
export function NavEscritorio() {
  return (
    <header className="fixed inset-x-0 top-5 z-40 hidden px-6 md:block">
      <nav
        aria-label="Principal"
        className="glass-oscuro mx-auto flex h-16 max-w-[1200px] items-center gap-8 rounded-full pr-2.5 pl-6"
      >
        <Marca />
        <ul className="flex items-center gap-1 text-[15px]">
          {links.map((l) => (
            <li key={l.label}>
              <Link
                href={l.href}
                aria-current={l.activo ? "page" : undefined}
                className="flex items-center gap-2 rounded-full px-4 py-2 text-tinta-2 transition-colors hover:text-tinta aria-[current=page]:bg-white/10 aria-[current=page]:text-tinta"
              >
                {l.label}
                {l.cuenta ? (
                  <span className="dato rounded-full bg-vivo px-1.5 py-px text-[10px] text-noche">{l.cuenta}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-label="Buscar"
            className="grid size-11 place-items-center rounded-full text-tinta transition-colors hover:bg-white/10"
          >
            <Buscar size={20} />
          </button>
          <button
            type="button"
            aria-label="Notificaciones"
            className="relative grid size-11 place-items-center rounded-full text-tinta transition-colors hover:bg-white/10"
          >
            <Notificacion size={20} />
            <span className="absolute top-2.5 right-3 size-2 rounded-full bg-vivo" />
          </button>
          <Link
            href="/vivo"
            className="flex h-11 items-center gap-2 rounded-full bg-lima pr-5 pl-4 text-[15px] font-medium text-noche transition-transform hover:scale-[1.02]"
          >
            <Microfono size={18} />
            Dar una charla
          </Link>
        </div>
      </nav>
    </header>
  );
}

/** Encabezado de celular: marca y acciones rápidas. */
export function EncabezadoCelular() {
  return (
    <header className="fixed inset-x-0 top-0 z-40 px-4 pt-[max(env(safe-area-inset-top),12px)] md:hidden">
      <div className="glass-oscuro flex h-14 items-center justify-between rounded-full pr-1.5 pl-5">
        <Marca />
        <div className="flex items-center">
          <button type="button" aria-label="Buscar" className="grid size-11 place-items-center rounded-full text-tinta">
            <Buscar size={20} />
          </button>
          <button type="button" aria-label="Notificaciones" className="relative grid size-11 place-items-center rounded-full text-tinta">
            <Notificacion size={20} />
            <span className="absolute top-2.5 right-3 size-2 rounded-full bg-vivo" />
          </button>
        </div>
      </div>
    </header>
  );
}

const tabs = [
  { label: "Inicio", icono: Inicio, activo: true },
  { label: "En vivo", icono: EnVivo },
  { label: "Crear", icono: Crear, central: true },
  { label: "Guardados", icono: Guardar },
  { label: "Perfil", icono: Perfil },
];

/** Barra de pestañas de celular: cápsula de cristal flotante con «Crear» al centro. */
export function BarraPestanas() {
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)] md:hidden"
    >
      <ul className="glass-oscuro flex h-16 items-center justify-around rounded-full px-2">
        {tabs.map(({ label, icono: Icono, activo, central }) => (
          <li key={label}>
            {central ? (
              <Link href="/vivo" aria-label="Dar una charla" className="grid size-12 place-items-center rounded-full bg-lima text-noche">
                <Icono size={24} />
              </Link>
            ) : (
              <Link
                href="#"
                aria-current={activo ? "page" : undefined}
                className="flex min-w-14 flex-col items-center gap-1 text-[10px] text-tinta-3 aria-[current=page]:text-tinta"
              >
                <Icono size={22} />
                {label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
