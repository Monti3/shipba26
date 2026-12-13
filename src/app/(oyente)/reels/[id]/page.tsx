import type { Metadata } from "next";
import { Suspense } from "react";
import { EsqueletoFeed } from "@/components/oyente/EsqueletoFeed";
import { FeedReels } from "@/components/oyente/FeedReels";
import { urlDelSitio } from "@/lib/db/formato";
import { primerosReels, reelParaCompartir } from "@/lib/db/servidor";

type Props = PageProps<"/reels/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const reel = await reelParaCompartir(id);
  if (!reel) return { title: "Reels · LiveGuide" };
  const de = [reel.speaker?.nombre, reel.charla.titulo].filter(Boolean).join(" · ");
  const descripcion = `Una idea de «${reel.charla.titulo}»${reel.speaker?.nombre ? `, por ${reel.speaker.nombre}` : ""}. Mirala y abrí la charla entera con sus slides interactivas.`;
  return {
    title: `${reel.titulo} · LiveGuide`,
    description: descripcion,
    alternates: { canonical: `/reels/${reel.id}` },
    openGraph: {
      type: "video.other",
      siteName: "LiveGuide",
      title: reel.titulo,
      description: de || descripcion,
      url: `/reels/${reel.id}`,
      videos: [{ url: new URL(reel.video_url, urlDelSitio()).toString(), type: "video/mp4", width: 720, height: 1280 }],
    },
    twitter: { card: "summary_large_image", title: reel.titulo, description: de || descripcion },
  };
}

/** El feed abierto en un reel puntual: es el link que se comparte. Si el reel ya no existe, el feed normal. */
export default function ReelCompartido({ params }: Props) {
  return (
    <main className="h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-3.5rem)]">
      <Suspense fallback={<EsqueletoFeed />}>
        <Feed params={params} />
      </Suspense>
    </main>
  );
}

async function Feed({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const [primero, inicial] = await Promise.all([reelParaCompartir(id), primerosReels()]);
  return <FeedReels inicial={inicial} primero={primero} />;
}
