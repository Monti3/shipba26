import Link from "next/link";
import { Marca } from "@/components/home/Marca";
import { Motivo } from "@/design/Motivo";

export default function NoEncontrada() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-noche px-5 py-24 text-tinta">
      <div className="absolute top-[max(env(safe-area-inset-top),20px)] left-5 md:left-10">
        <Marca />
      </div>
      <div className="relative w-full max-w-[560px]">
        <Motivo modo="quieto" className="mb-14 w-[112px] opacity-80" />
        <div className="relative">
          <p className="dato text-tinta-3">404</p>
          <h1 className="mt-4 text-[clamp(36px,6vw,60px)] leading-[1] font-light tracking-[-0.05em]">Acá no hay ninguna charla.</h1>
          <p className="mt-5 text-[17px] leading-relaxed text-tinta-2">Si te pasaron un link o un QR, puede que la charla ya haya terminado.</p>
          <div className="mt-9 flex flex-wrap gap-2.5">
            <Link href="/" className="boton-primario h-12 px-6 text-[16px]">
              Ir al inicio
            </Link>
            <Link href="/#entrar" className="boton h-12 px-6 text-[16px]">
              Entrar con código
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
