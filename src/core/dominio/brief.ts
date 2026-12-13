import { z } from "zod";

/** Paleta con la que se pintan las slides de una charla. */
export const PaletaSchema = z.object({
  fondo: z.string(),
  texto: z.string(),
  acento: z.string(),
  acento2: z.string(),
});
export type Paleta = z.infer<typeof PaletaSchema>;

/** Brief del speaker (LG-41): se carga antes de la charla y orienta al motor. */
export const BriefSchema = z.object({
  contexto: z.string().max(4000).default(""),
  glosario: z.array(z.string()).max(60).default([]),
  paleta: PaletaSchema,
});
export type Brief = z.infer<typeof BriefSchema>;

export const BRIEF_POR_DEFECTO: Brief = {
  contexto: "",
  glosario: [],
  paleta: { fondo: "#101014", texto: "#F5F4F2", acento: "#8455FF", acento2: "#BEACFF" },
};
