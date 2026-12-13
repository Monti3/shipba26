import { Suspense } from "react";
import { ElegirMotor, EsperaEstudio } from "@/components/estudio/ElegirMotor";
import { EstudioFresco } from "@/components/estudio/EstudioFresco";

/**
 * /vivo. El modo (V1, escena=1 de Codex, V2 en vivo o el ensayo ?motor=v2&ensayo=1) se decide en el
 * cliente, una vez, leyendo la URL (ElegirMotor, con useSearchParams dentro de este <Suspense>).
 *
 * El respaldo es un cascarón quieto (EsperaEstudio), NUNCA un estudio: antes era el Prototipo V1, y
 * ese respaldo se montaba de verdad (cámara, sala con su código, emisor) en la navegación del
 * cliente hasta que llegaba el estudio real, que lo reemplazaba unos cientos de ms después. El
 * speaker que tocaba «Salir en vivo» en ese lapso salía en vivo en el respaldo y volvía a la
 * preparación del estudio nuevo, con otro código de sala (el QR que ya vio el público dejaba de
 * servir) y la cámara abierta dos veces.
 *
 * EstudioFresco envuelve la decisión: cada visita (también volver con un link, que con
 * cacheComponents solo muestra la ruta escondida) monta un estudio nuevo y vuelve a leer el modo.
 */
export default function Vivo() {
  return (
    <Suspense fallback={<EsperaEstudio />}>
      <EstudioFresco>
        <ElegirMotor />
      </EstudioFresco>
    </Suspense>
  );
}
