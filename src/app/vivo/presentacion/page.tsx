import type { Metadata } from "next";
import { PantallaPresentacion } from "@/components/presentacion/PantallaPresentacion";

export const metadata: Metadata = {
  title: "LiveGuide · Presentación",
  description: "Las slides de la charla a pantalla completa, para el proyector o la segunda pantalla.",
};

/** /vivo/presentacion · ventana de proyección del modo presentación. La abre el estudio (P). */
export default function Presentacion() {
  return <PantallaPresentacion />;
}
