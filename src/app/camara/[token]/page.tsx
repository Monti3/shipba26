import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { VistaCamaraCelular } from "@/components/camara/VistaCamaraCelular";

export const metadata: Metadata = {
  title: "LiveGuide · Cámara del celular",
  description: "Usá este teléfono como cámara de tu charla.",
  // Página privada del speaker: no se indexa ni deja el token en el referer.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: "#000000", viewportFit: "cover", userScalable: false };

/**
 * /camara/<token> · se abre escaneando el QR privado del estudio. El token se lee en el
 * cliente (useParams dentro de Suspense): con cacheComponents la página es una cáscara estática.
 */
export default function CamaraDelCelular() {
  return (
    <Suspense fallback={<main className="h-dvh bg-noche" />}>
      <VistaCamaraCelular />
    </Suspense>
  );
}
