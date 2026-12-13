/**
 * Auras: degradados de puntos libres que identifican cada charla.
 * La familia "Ácido" es la de la marca; las demás son variaciones
 * cercanas para distinguir categorías sin romper la identidad.
 * Cada paleta tiene 3 luces y un "hondo" que da profundidad.
 */
export type AuraPalette = {
  name: string;
  colors: [string, string, string, string];
};

export const palettes = {
  /** La del mockup E-Cristal: honda, deja mucho negro. */
  abismo: { name: "Abismo", colors: ["#9B5CFF", "#00E8C6", "#2340FF", "#060818"] },
  acido: { name: "Ácido", colors: ["#D4FF3A", "#2EFFB0", "#00B2FF", "#062A4F"] },
  marea: { name: "Marea", colors: ["#2EFFB0", "#00B2FF", "#2A5BFF", "#04213F"] },
  solar: { name: "Solar", colors: ["#F2FF5C", "#D4FF3A", "#2EFFB0", "#0B3A2E"] },
  ion: { name: "Ion", colors: ["#00B2FF", "#7A6CFF", "#2EFFB0", "#0A1B4D"] },
} satisfies Record<string, AuraPalette>;

export type PaletteKey = keyof typeof palettes;

export function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace("#", ""), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/** Respaldo en CSS (sin WebGL): luces superpuestas que cubren todo el plano. */
export function auraCss(key: PaletteKey): string {
  const [a, b, c, d] = palettes[key].colors;
  return [
    `radial-gradient(60% 70% at 18% 22%, ${a} 0%, transparent 62%)`,
    `radial-gradient(65% 75% at 85% 18%, ${c} 0%, transparent 64%)`,
    `radial-gradient(70% 80% at 62% 88%, ${b} 0%, transparent 66%)`,
    `linear-gradient(160deg, ${d}, #05060A)`,
  ].join(", ");
}
