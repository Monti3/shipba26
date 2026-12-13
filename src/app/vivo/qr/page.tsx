import type { Metadata } from "next";
import { Suspense } from "react";
import { ProyeccionQr } from "@/components/qr/ProyeccionQr";

export const metadata: Metadata = {
  title: "LiveGuide · QR de la charla",
  description: "QR a pantalla completa para que el público entre a la charla desde el celular.",
};

/**
 * /vivo/qr?codigo=XXXXX · para la segunda pantalla o el proyector.
 * El código se lee en el cliente (useSearchParams dentro de Suspense): con cacheComponents
 * la página queda prerenderizada como cáscara estática y no depende del servidor en plena charla.
 */
export default function QrDeLaCharla() {
  return (
    <Suspense fallback={<div className="h-dvh bg-noche" />}>
      <ProyeccionQr />
    </Suspense>
  );
}
