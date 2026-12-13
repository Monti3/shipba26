import type { Metadata } from "next";
import { Suspense } from "react";
import { Revision } from "@/components/charlas/Revision";

export const metadata: Metadata = {
  title: "LiveGuide · Revisar y publicar",
  description: "Revisá las slides, aprobá los reels y publicá tu charla.",
};

/** Revisión de una charla propia. El id se lee en el navegador: la página es la misma para todas. */
export default function PaginaCharla() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-noche" />}>
      <Revision />
    </Suspense>
  );
}
