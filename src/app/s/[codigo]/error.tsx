"use client";

import { PantallaError } from "@/observabilidad/PantallaError";

export default function ErrorDePublico({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <PantallaError
      zona="publico"
      error={error}
      retry={retry}
      titulo="Se cortó la charla en tu pantalla."
      texto="La charla sigue. Tocá reintentar para volver a engancharte donde está el speaker."
    />
  );
}
