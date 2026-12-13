import { Suspense } from "react";
import { Prototipo } from "@/components/Prototipo";
import { ElegirMotor } from "@/components/estudio/ElegirMotor";

/**
 * /vivo. El modo (V1, escena=1 de Codex o el ensayo ?motor=v2) se decide en el cliente, una vez,
 * leyendo la URL (ElegirMotor). El HTML prerenderizado sigue siendo el estudio V1 de siempre: es el
 * respaldo del <Suspense>, que React descarta sin montarlo (no corre ningún efecto: ni cámara ni sala)
 * cuando dibuja el modo real. En ?motor=v2 un script mínimo oculta ese respaldo antes del primer
 * pintado para que no destelle el estudio.
 */
export default function Vivo() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: OCULTAR_V1_EN_ENSAYO }} />
      <Suspense
        fallback={
          <div className="lg-respaldo-v1 contents">
            <Prototipo />
          </div>
        }
      >
        <ElegirMotor />
      </Suspense>
    </>
  );
}

/** Agrega una regla de estilo al <head> (no toca atributos que React hidrata). */
const OCULTAR_V1_EN_ENSAYO = `try{if(/[?&]motor=v2(&|$)/.test(location.search)){var e=document.createElement("style");e.textContent=".lg-respaldo-v1{display:none!important}";document.head.appendChild(e)}}catch(e){}`;
