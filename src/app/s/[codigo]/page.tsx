import type { Metadata } from "next";
import { Suspense } from "react";
import { Espera } from "@/components/publico/Espera";
import { VistaPublico } from "@/components/publico/VistaPublico";

export const metadata: Metadata = {
  title: "LiveGuide · Charla en vivo",
  description: "Seguí la charla en vivo desde tu celular: el tablero que se genera mientras habla y los reels de cada idea.",
};

/** Página del público: entra por QR, sin cuenta. Todo llega en vivo por el navegador. */
export default function Charla() {
  return (
    <Suspense fallback={<Espera codigo="" conexion="conectando" />}>
      <VistaPublico />
    </Suspense>
  );
}
