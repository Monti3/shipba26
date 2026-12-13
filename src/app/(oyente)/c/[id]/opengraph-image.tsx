import { TAMANO_OG, tarjetaOg } from "@/components/oyente/tarjeta-og";
import { duracionLarga, plural } from "@/lib/db/formato";
import { charlaPublicada } from "@/lib/db/servidor";

export const alt = "Charla publicada en LiveGuide";
export const size = TAMANO_OG;
export const contentType = "image/png";

export default async function Imagen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await charlaPublicada(id);
  const pie = c
    ? [c.speaker?.nombre, duracionLarga(c.duracion_s), c.slides.length && plural(c.slides.length, "slide interactiva", "slides interactivas")].filter(Boolean).join("  ·  ")
    : "Slides interactivas generadas en vivo";
  return tarjetaOg({ rotulo: "Charla", titulo: c?.titulo || "Una charla en LiveGuide", pie });
}
