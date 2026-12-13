"use client";

import { PantallaError } from "@/observabilidad/PantallaError";

/** El estudio falla aparte: el resto de la app (y el público que ya está mirando) sigue en pie. */
export default function ErrorDeEstudio({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <PantallaError
      zona="estudio"
      error={error}
      retry={retry}
      titulo="El estudio se trabó."
      texto="Tocá reintentar y volvé a iniciar la transmisión: la cámara y el micrófono se reconectan solos. Los reels que ya se subieron siguen publicados."
    />
  );
}
