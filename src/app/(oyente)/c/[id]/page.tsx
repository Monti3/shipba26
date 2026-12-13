import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { VisorCharla } from "@/components/oyente/VisorCharla";
import { duracionLarga, plural } from "@/lib/db/formato";
import { charlaPublicada } from "@/lib/db/servidor";

type Props = PageProps<"/c/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const charla = await charlaPublicada(id);
  if (!charla) return { title: "Charla · LiveGuide" };
  const datos = [
    charla.speaker?.nombre,
    duracionLarga(charla.duracion_s),
    charla.slides.length && plural(charla.slides.length, "slide interactiva", "slides interactivas"),
    charla.reels.length && plural(charla.reels.length, "reel", "reels"),
  ].filter(Boolean);
  const descripcion = charla.descripcion || `${datos.join(" · ")}. Las slides se generaron en vivo mientras hablaba: se pueden tocar.`;
  return {
    title: `${charla.titulo} · LiveGuide`,
    description: descripcion,
    alternates: { canonical: `/c/${charla.id}` },
    openGraph: {
      type: "article",
      siteName: "LiveGuide",
      title: charla.titulo,
      description: descripcion,
      url: `/c/${charla.id}`,
      publishedTime: charla.publicada_en ?? undefined,
      authors: charla.speaker?.nombre ? [charla.speaker.nombre] : undefined,
      // Si la charla tiene portada propia, es esa; si no, la imagen generada (opengraph-image.tsx).
      ...(charla.portada_url ? { images: [charla.portada_url] } : {}),
    },
    twitter: { card: "summary_large_image", title: charla.titulo, description: descripcion },
  };
}

/** Una charla publicada: slides navegables y sus reels. */
export default function Charla({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-[70dvh]" />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const charla = await charlaPublicada(id);
  if (!charla) notFound();
  return <VisorCharla charla={charla} />;
}
