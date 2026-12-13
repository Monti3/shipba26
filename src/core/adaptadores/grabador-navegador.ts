import { Grabador } from "@/lib/vivo";
import { REEL_MINIMO_MS } from "../dominio/reel";
import type { GrabadorDeReels } from "../puertos";

/**
 * Graba el reel por tramos con MediaRecorder (canvas 9:16 con subtítulos). Envuelve `Grabador` tal cual está.
 * La UI es dueña de la cámara (elige dispositivos, muestra la vista previa) y la presta con `stream`.
 */
export function crearGrabadorNavegador(stream: () => MediaStream | null): GrabadorDeReels {
  let actual: Grabador | null = null;
  return {
    iniciar(alReel) {
      const s = stream();
      if (!s) return;
      actual = new Grabador(s, (r) =>
        alReel({ id: r.id, titulo: r.titulo, tipo: r.tipo, duracionMs: r.duracionMs, texto: r.texto, urlLocal: r.url }, r.blob),
      );
      actual.iniciar();
    },
    anotar: (frase, segmento) => actual?.anotar(frase, segmento),
    parcial: (texto) => actual?.parcial(texto),
    cortar: (titulo) => actual?.cortar(titulo, REEL_MINIMO_MS) ?? false,
    detener(tituloFinal) {
      actual?.detener(tituloFinal);
      actual = null;
    },
  };
}
