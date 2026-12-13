import { z } from "zod";

/** Brief del speaker (LG-41): se carga antes de la charla y orienta a la IA. */
export const BriefSchema = z.object({
  contexto: z.string().max(4000).default(""),
  glosario: z.array(z.string()).max(60).default([]),
  paleta: z.object({
    fondo: z.string(),
    texto: z.string(),
    acento: z.string(),
    acento2: z.string(),
  }),
});
export type Brief = z.infer<typeof BriefSchema>;

/** Identidad de LiveGuide: Tinta, Papel, Violeta y Lavanda. */
export const BRIEF_POR_DEFECTO: Brief = {
  contexto: "",
  glosario: [],
  paleta: {
    fondo: "#101014",
    texto: "#F5F4F2",
    acento: "#8455FF",
    acento2: "#BEACFF",
  },
};

export function glosarioDesdeTexto(texto: string): string[] {
  return texto
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 60);
}
