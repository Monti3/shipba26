import type { Metadata } from "next";
import Link from "next/link";
import { Portada } from "@/components/oyente/Portada";
import { duracionLarga, fechaCorta, plural } from "@/lib/db/formato";
import { listaDeCharlas } from "@/lib/db/servidor";

export const metadata: Metadata = {
  title: "Charlas · LiveGuide",
  description: "Charlas publicadas con LiveGuide: las slides interactivas que se generaron en vivo y los reels de cada idea.",
  openGraph: { title: "Charlas · LiveGuide", description: "Las slides interactivas que se generaron en vivo y los reels de cada idea." },
};

/** Charlas publicadas: una lista, sin adornos. La más nueva arriba. */
export default async function Charlas() {
  const { items, origen } = await listaDeCharlas();
  return (
    <main className="mx-auto w-full max-w-[1120px] px-4 pt-10 pb-16 md:px-10 md:pt-16 md:pb-24">
      <header className="flex items-end justify-between gap-6">
        <div>
          <p className="dato mb-4 text-tinta-3">{origen === "demo" ? "Charlas de ejemplo" : "Publicadas"}</p>
          <h1 className="text-[clamp(34px,5vw,60px)] leading-[1] font-extralight tracking-[-0.045em]">Charlas</h1>
        </div>
        {items.length > 0 && <p className="dato pb-1.5 text-tinta-3">{plural(items.length, "charla", "charlas")}</p>}
      </header>

      {items.length === 0 ? (
        <div className="mt-12 border-t border-linea pt-10">
          <p className="max-w-[440px] text-[17px] leading-relaxed text-tinta-2">Todavía no hay charlas publicadas. Aparecen acá cuando alguien termina de hablar y decide compartirla.</p>
          <Link href="/#entrar" className="boton-primario mt-7">
            Entrar a una charla en vivo
          </Link>
        </div>
      ) : (
        <ul className="mt-9 border-t border-linea md:mt-12">
          {items.map((c) => {
            const meta = [fechaCorta(c.publicada_en ?? c.empezo_en), duracionLarga(c.duracion_s)].filter(Boolean);
            const cuenta = [c.cantidadSlides && plural(c.cantidadSlides, "slide", "slides"), c.cantidadReels && plural(c.cantidadReels, "reel", "reels")].filter(Boolean);
            return (
              <li key={c.id} className="border-b border-linea">
                <Link href={`/c/${c.id}`} className="group grid grid-cols-[132px_minmax(0,1fr)] items-center gap-4 py-5 md:grid-cols-[264px_minmax(0,1fr)_auto] md:gap-9 md:py-7">
                  <Portada portada={c.portada} className="transition-[box-shadow] group-hover:ring-linea-2" />
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 text-[18px] leading-[1.15] font-normal tracking-[-0.02em] text-balance text-tinta md:text-[26px] md:font-light md:tracking-[-0.03em]">
                      {c.titulo || "Charla sin título"}
                    </h2>
                    {c.speaker?.nombre ? <p className="mt-1.5 truncate text-[14px] text-tinta-2 md:mt-2.5 md:text-[16px]">{c.speaker.nombre}</p> : null}
                    {c.descripcion ? <p className="mt-2.5 line-clamp-2 max-w-[520px] text-[15px] leading-relaxed text-tinta-3 max-md:hidden">{c.descripcion}</p> : null}
                    <p className="mt-2 truncate text-[13px] text-tinta-3 md:hidden">{[duracionLarga(c.duracion_s), ...cuenta].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="dato flex flex-col items-end gap-2 text-right text-tinta-3 max-md:hidden">
                    <span className="text-tinta-2">{meta.join(" · ")}</span>
                    <span>{cuenta.join(" · ")}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
