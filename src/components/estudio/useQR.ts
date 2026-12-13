"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** Dirección pública de la charla (/s/CODIGO) y su QR en data URL. */
export function useQR(codigo: string | null, ancho = 720) {
  const [qr, setQr] = useState<{ url: string; img: string } | null>(null);
  const url = codigo && typeof window !== "undefined" ? `${window.location.origin}/s/${codigo}` : null;

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    QRCode.toDataURL(url, { margin: 1, width: ancho, color: { dark: "#05060a", light: "#f3f6f8" } }).then((img) => vivo && setQr({ url, img }));
    return () => {
      vivo = false;
    };
  }, [url, ancho]);

  return { url, qr: qr && qr.url === url ? qr.img : null };
}
