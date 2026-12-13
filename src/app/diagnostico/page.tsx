import type { Metadata } from "next";
import { VistaDiagnostico } from "./VistaDiagnostico";

export const metadata: Metadata = {
  title: "LiveGuide · Diagnóstico",
  robots: { index: false },
};

/** Errores y latencias que juntó este navegador. Sirve en el celular, donde no hay consola. */
export default function Diagnostico() {
  return <VistaDiagnostico />;
}
