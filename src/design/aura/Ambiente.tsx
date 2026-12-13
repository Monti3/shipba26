import { Aura } from "./Aura";
import type { PaletteKey } from "./palettes";

/** Paleta del fondo de la interfaz: la del teléfono del mockup E-Cristal. */
export const PALETA_AMBIENTE: PaletteKey = "abismo";

/**
 * El fondo vivo de la interfaz: el aura, honda y con un velo, para que el cristal tenga
 * algo detrás y el texto blanco se lea encima (≥ 4,5:1 en las zonas más claras).
 *
 * - `fija`: cubre la ventana y no se mueve con el scroll (pantallas de una sola vista).
 * - sin `fija`: llena a su padre (que debe ser `relative`); con `fundir` se apaga hacia abajo
 *   para empalmar con el negro del resto de la página.
 *
 * El contenido va encima, en un hermano con `relative`.
 */
export function Ambiente({
  palette = PALETA_AMBIENTE,
  seed = 1.7,
  velo = 0.18,
  fija = false,
  fundir = false,
  className = "",
}: {
  palette?: PaletteKey;
  seed?: number;
  /** 0 = aura plena; 1 = negro. */
  velo?: number;
  fija?: boolean;
  fundir?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none ${fija ? "fixed" : "absolute"} inset-0 overflow-hidden ${className}`}
      style={fundir ? { maskImage: "linear-gradient(to bottom, black 45%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, black 45%, transparent)" } : undefined}
    >
      <Aura palette={palette} seed={seed} depth={1} contraste={0.62} speed={0.7} className="absolute inset-0" />
      <div className="absolute inset-0" style={{ background: `rgb(5 6 10 / ${velo})` }} />
    </div>
  );
}
