"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Flecha } from "@/design/icons";
import { useCharlas } from "./CharlasContexto";

const leerMia = () => {
  try {
    return localStorage.getItem("lg-charla-vivo");
  } catch {
    return null;
  }
};
const sinSuscripcion = () => () => {};

/**
 * Las charlas que están en vivo ahora mismo, con lo último que dijo cada speaker.
 * Nada de muestra: si no contesta nadie en el vestíbulo, se dice eso.
 */
export function CharlasEnVivo() {
  const { charlas, estado } = useCharlas();
  const mia = useSyncExternalStore(sinSuscripcion, leerMia, () => null);

  return (
    <section aria-labelledby="t-en-vivo" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="t-en-vivo" className="dato flex items-center gap-2 text-tinta-3">
          <span className={`size-1.5 rounded-full ${charlas.length ? "animate-pulse bg-vivo" : "bg-tinta-3"}`} />
          En vivo ahora
        </h2>
        {charlas.length > 0 && <span className="dato text-tinta-3">{charlas.length === 1 ? "1 charla" : `${charlas.length} charlas`}</span>}
      </div>

      {charlas.length > 0 ? (
        <ul className="flex flex-col border-t border-linea">
          {charlas.map((c) => (
            <li key={c.codigo} className="border-b border-linea">
              <Link
                href={`/s/${c.codigo}`}
                className="group flex items-center gap-4 py-4 transition-colors hover:bg-white/[0.03] md:px-2"
              >
                <span className="flex shrink-0 items-center gap-2 font-mono text-[15px] tracking-[0.12em] text-tinta">
                  <span className="size-2 rounded-full bg-vivo" />
                  {c.codigo}
                </span>
                <span className="min-w-0 flex-1">
                  {mia === c.codigo && <span className="dato mb-1 block text-lima">Tu charla</span>}
                  <span className={`line-clamp-2 text-[15px] leading-snug ${c.frase ? "text-tinta-2" : "text-tinta-3"}`}>
                    {c.frase ? `«${c.frase}»` : "Recién empieza…"}
                  </span>
                </span>
                <Flecha size={20} className="shrink-0 text-tinta-3 transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-tinta" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-linea px-5 py-6">
          {estado === "buscando" ? (
            <p className="text-[15px] text-tinta-2">Buscando charlas en vivo…</p>
          ) : estado === "apagado" ? (
            <>
              <p className="text-[15px] text-tinta">La lista en vivo está apagada en este entorno.</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-tinta-3">Con el código entrás igual.</p>
            </>
          ) : estado === "listo" ? (
            <>
              <p className="text-[15px] text-tinta">Nadie está dando una charla ahora.</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-tinta-3">
                Cuando alguien salga en vivo aparece acá, sin recargar. Si ya tenés el código, escribilo.
              </p>
            </>
          ) : (
            <>
              <p className="text-[15px] text-tinta">No pudimos ver qué charlas están en vivo.</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-tinta-3">Con el código entrás igual.</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
