import Link from "next/link";

export default function NoEncontrada() {
  return (
    <main className="grid min-h-dvh place-items-center bg-noche px-6 py-16 text-tinta">
      <div className="w-full max-w-[560px]">
        <p className="dato text-tinta-3">404</p>
        <h1 className="mt-4 text-[clamp(36px,6vw,56px)] leading-[0.95] font-extralight tracking-[-0.04em]">
          Acá no hay ninguna charla.
        </h1>
        <p className="mt-5 text-[17px] leading-relaxed text-tinta-2">
          Si te pasaron un link o un QR, puede que la charla ya haya terminado.
        </p>
        <Link
          href="/"
          className="mt-9 inline-flex h-13 items-center rounded-full bg-lima px-6 text-base font-medium text-noche transition-transform hover:scale-[1.02]"
        >
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
