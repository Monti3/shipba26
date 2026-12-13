import type { Metadata } from "next";
import { FeedReels } from "@/components/oyente/FeedReels";
import { primerosReels } from "@/lib/db/servidor";

export const metadata: Metadata = {
  title: "Reels · LiveGuide",
  description: "Las ideas de cada charla, cortadas en reels de segundos. Deslizá y, si una te engancha, abrí la charla entera.",
  openGraph: { title: "Reels · LiveGuide", description: "Las ideas de cada charla, cortadas en reels de segundos." },
};

/** Feed de reels publicados. Arranca por el más nuevo. */
export default async function Reels() {
  const inicial = await primerosReels();
  return (
    <main className="h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-3.5rem)]">
      <FeedReels inicial={inicial} />
    </main>
  );
}
