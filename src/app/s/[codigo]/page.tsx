import type { Metadata } from "next";
import { Suspense } from "react";
import { VistaPublico } from "@/components/publico/VistaPublico";

export const metadata: Metadata = {
  title: "LiveGuide · Charla en vivo",
  description: "Seguí la charla en vivo desde tu celular: el tablero que se genera mientras habla y los reels de cada idea.",
};

/** Página del público: entra por QR, sin cuenta. Todo llega en vivo por el navegador. */
export default function Charla() {
  return (
    <Suspense fallback={<div className="grid h-dvh place-items-center bg-noche text-tinta-2">Conectando con la charla…</div>}>
      <VistaPublico />
    </Suspense>
  );
}
