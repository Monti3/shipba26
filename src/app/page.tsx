import { Marca } from "@/components/home/Marca";
import { CharlasEnVivo } from "@/components/home/CharlasEnVivo";
import { DarCharla } from "@/components/home/DarCharla";
import { EntrarConCodigo } from "@/components/home/EntrarConCodigo";

/**
 * Inicio: dos entradas honestas, una por rol. El público entra con el código (o elige
 * una charla que está en vivo de verdad); el speaker sale en vivo desde el estudio.
 * En el celular va primero lo del público, que es quien más llega por acá.
 */
export default function Inicio() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1360px] flex-col px-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] md:px-8 md:py-6">
      <header className="flex h-12 items-center justify-between md:h-14">
        <Marca />
      </header>

      <main className="mt-4 grid flex-1 gap-4 md:mt-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:gap-6">
        <div className="order-2 flex md:order-1">
          <div className="flex-1 [&>section]:h-full">
            <DarCharla />
          </div>
        </div>

        <section aria-labelledby="t-entrar" className="order-1 flex flex-col gap-10 py-4 md:order-2 md:justify-center md:px-6 md:py-10">
          <div className="flex flex-col gap-6">
            <div>
              <p className="dato text-tinta-3">Para quien mira</p>
              <h2 id="t-entrar" className="mt-3 text-[clamp(32px,3.2vw,44px)] leading-none font-extralight tracking-[-0.035em]">
                Entrar a una charla
              </h2>
            </div>
            <EntrarConCodigo />
          </div>
          <CharlasEnVivo />
        </section>
      </main>
    </div>
  );
}
