import { CharlasEnVivo } from "@/components/home/CharlasEnVivo";
import { DarCharla } from "@/components/home/DarCharla";
import { EntrarConCodigo } from "@/components/home/EntrarConCodigo";
import { Marca } from "@/components/home/Marca";
import { TableroDemo } from "@/components/home/TableroDemo";

/**
 * Inicio: el producto funcionando (demostración guionada del tablero) y las dos
 * entradas, una por rol. En el celular: la idea y la escena primero, enseguida el
 * código para el público, después la lista en vivo y la entrada del speaker.
 */
export default function Inicio() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1440px] flex-col px-4 pt-[max(env(safe-area-inset-top),14px)] pb-[max(env(safe-area-inset-bottom),20px)] md:px-10 md:pt-6 md:pb-10">
      <header className="flex h-11 items-center md:h-12">
        <Marca />
      </header>

      <main className="mt-6 grid flex-1 grid-cols-1 gap-x-14 gap-y-8 [grid-template-areas:'titulo'_'escena'_'publico'_'speaker'] md:mt-8 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:grid-rows-[auto_auto_1fr] md:[grid-template-areas:'titulo_escena'_'speaker_escena'_'publico_escena']">
        <h1 className="[grid-area:titulo] text-[clamp(56px,7.6vw,128px)] leading-[0.86] font-extralight tracking-[-0.055em] md:pt-6">
          Hablá.
          <br />
          Se dibuja.
        </h1>

        <TableroDemo className="[grid-area:escena] aspect-[4/5] md:sticky md:top-6 md:aspect-auto md:h-[calc(100dvh-8.5rem)] md:max-h-[860px] md:min-h-[600px]" />

        <section aria-label="Dar una charla" className="[grid-area:speaker]">
          <DarCharla />
        </section>

        <section aria-labelledby="t-entrar" className="flex flex-col gap-8 [grid-area:publico] md:border-t md:border-linea md:pt-8">
          <div className="flex flex-col gap-4">
            <h2 id="t-entrar" className="text-[26px] leading-none font-light tracking-[-0.025em]">
              Entrar a una charla
            </h2>
            <EntrarConCodigo />
          </div>
          <CharlasEnVivo />
        </section>
      </main>
    </div>
  );
}
