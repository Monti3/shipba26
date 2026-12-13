"use client"; // Los límites de error tienen que ser componentes de cliente.

import { PantallaError } from "@/observabilidad/PantallaError";

export default function ErrorDeApp({ error, retry }: { error: unknown; retry: () => void }) {
  return <PantallaError zona="app" error={error} retry={retry} />;
}
