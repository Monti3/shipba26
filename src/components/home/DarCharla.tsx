import Link from "next/link";
import { Microfono } from "@/design/icons";

/** Entrada del speaker: qué pasa cuando hablás y un solo botón. */
export function DarCharla() {
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[460px] text-[17px] leading-relaxed text-tinta-2 md:text-[18px]">
        Mientras explicás, LiveGuide entiende la idea y la dibuja en un tablero que el público toca desde el celular. Cada idea que cerrás sale como reel.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Link
          href="/vivo"
          className="flex h-14 items-center gap-2.5 rounded-full bg-lima pr-7 pl-5 text-[17px] font-medium text-noche transition-transform hover:scale-[1.02]"
        >
          <Microfono size={20} />
          Dar una charla
        </Link>
        <span className="dato text-tinta-3">Cámara y micrófono · desde la compu</span>
      </div>
    </div>
  );
}
