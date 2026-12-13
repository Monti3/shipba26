import { TAMANO_OG, tarjetaOg } from "@/components/oyente/tarjeta-og";
import { reelParaCompartir } from "@/lib/db/servidor";

export const alt = "Reel de una charla en LiveGuide";
export const size = TAMANO_OG;
export const contentType = "image/png";

export default async function Imagen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await reelParaCompartir(id);
  const pie = r ? [r.speaker?.nombre, r.charla.titulo].filter(Boolean).join("  ·  ") : "Las ideas de cada charla, en segundos";
  return tarjetaOg({ rotulo: "Reel", titulo: r?.titulo || "Un reel de LiveGuide", pie });
}
