import { Generado } from "@/design/icons";
import type { Portada as TipoPortada } from "@/lib/db/tipos-lectura";

/**
 * Portada de una charla en 16:9: la imagen cargada, el primer cuadro de su primer reel
 * o su primera slide (título y tema, como la slide base; liviana: sin iframe en la lista).
 */
export function Portada({ portada, className = "" }: { portada: TipoPortada; className?: string }) {
  const caja = `relative aspect-video overflow-hidden rounded-[14px] bg-[#05060A] ring-1 ring-linea ${className}`;
  if (portada?.tipo === "imagen") {
    return (
      <div className={caja}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={portada.url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      </div>
    );
  }
  if (portada?.tipo === "video") {
    return (
      <div className={caja}>
        {/* Solo metadatos: el navegador pinta el primer cuadro y no baja el video. */}
        <video src={`${portada.url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden className="absolute inset-0 h-full w-full object-cover object-[50%_22%]" />
      </div>
    );
  }
  return (
    <div className={`${caja} [container-type:inline-size]`}>
      <div className="absolute inset-0 flex flex-col justify-center px-[8cqw]">
        {portada?.tema ? <p className="truncate font-mono text-[max(8px,3.2cqw)] tracking-[0.14em] text-tinta-3 uppercase">{portada.tema}</p> : null}
        <p className="mt-[2.5cqw] line-clamp-3 text-[max(13px,8.4cqw)] leading-[1.04] font-extralight tracking-[-0.035em] text-tinta">
          {portada?.titulo ?? "Charla"}
        </p>
      </div>
      <Generado size={16} className="absolute right-[5cqw] bottom-[5cqw] text-tinta-3" />
    </div>
  );
}
