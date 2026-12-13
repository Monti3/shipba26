import Link from "next/link";
import { Ambiente } from "@/design/aura/Ambiente";

export default function NoEncontrada() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-noche px-4 py-16 text-tinta">
      <Ambiente seed={4.2} />
      <div className="glass relative w-full max-w-[560px] rounded-[32px] p-7 md:p-10">
        <p className="dato text-tinta-2">404</p>
        <h1 className="mt-4 text-[clamp(36px,6vw,56px)] leading-[0.95] font-extralight tracking-[-0.04em]">
          Acá no hay ninguna charla.
        </h1>
        <p className="mt-5 text-[17px] leading-relaxed text-tinta-2">
          Si te pasaron un link o un QR, puede que la charla ya haya terminado.
        </p>
        <Link
          href="/"
          className="boton-primario boton-g mt-9"
        >
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
