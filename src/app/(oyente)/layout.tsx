import type { Metadata } from "next";
import type { ReactNode } from "react";
import { NavOyente } from "@/components/oyente/NavOyente";
import { urlDelSitio } from "@/lib/db/formato";

/**
 * App del oyente: lo publicado (reels, charlas, una charla). Comparten la navegación:
 * barra inferior en el celular, superior en la compu. El estudio y la charla en vivo no pasan por acá.
 */
export const metadata: Metadata = {
  metadataBase: new URL(urlDelSitio()),
  openGraph: { siteName: "LiveGuide", locale: "es_AR", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function AppOyente({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-noche text-tinta">
      <NavOyente />
      <div className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pt-14 md:pb-0">{children}</div>
    </div>
  );
}
