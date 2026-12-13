"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { publicoDisponible } from "@/lib/publico";

type Props = {
  codigo: string | null;
  conexion: "apagado" | "conectando" | "conectado" | "error";
  alCerrar: () => void;
};

const textoConexion = {
  apagado: "Sin conexión con el público",
  conectando: "Conectando con el público…",
  conectado: "Transmitiendo al público",
  error: "No se pudo conectar con el público",
};

/** Panel para proyectar: QR grande y dirección corta para que el público entre desde el celular. */
export function PanelPublico({ codigo, conexion, alCerrar }: Props) {
  const [qr, setQr] = useState<string | null>(null);
  const url = codigo && typeof window !== "undefined" ? `${window.location.origin}/s/${codigo}` : null;

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    QRCode.toDataURL(url, { margin: 1, width: 720, color: { dark: "#05060a", light: "#f3f6f8" } }).then((d) => vivo && setQr(d));
    return () => {
      vivo = false;
    };
  }, [url]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [alCerrar]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Entrar desde el celular" className="absolute inset-0 z-[60] grid place-items-center bg-noche/90 p-8 backdrop-blur-xl">
      <div className="flex w-full max-w-[1000px] flex-col items-center gap-10 md:flex-row md:items-center">
        {publicoDisponible && qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`QR para entrar a la charla ${codigo}`} className="size-[min(60vh,420px)] shrink-0 rounded-[28px]" />
        ) : (
          <div className="grid size-[min(60vh,420px)] shrink-0 place-items-center rounded-[28px] border border-linea p-8 text-center text-tinta-2">
            {publicoDisponible ? "Iniciá la transmisión para generar el código." : "Público desactivado: faltan claves de Supabase (NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY)."}
          </div>
        )}
        <div className="flex flex-col gap-5">
          <p className="dato text-tinta-3">Mirá la charla en tu celular</p>
          <p className="text-[clamp(40px,5vw,72px)] leading-[0.95] font-extralight tracking-[-0.045em]">Escaneá y seguila en vivo.</p>
          {url && (
            <p className="font-mono text-[clamp(18px,1.8vw,26px)] text-lima">
              {url.replace(/^https?:\/\//, "")}
            </p>
          )}
          <p className="dato flex items-center gap-2 text-tinta-2">
            <span className={`size-1.5 rounded-full ${conexion === "conectado" ? "bg-menta" : conexion === "error" ? "bg-vivo" : "bg-tinta-3"}`} />
            {textoConexion[conexion]}
          </p>
          <button type="button" onClick={alCerrar} className="mt-2 h-11 w-fit rounded-full border border-linea px-5 text-tinta-2 hover:text-tinta">
            Volver al tablero
          </button>
        </div>
      </div>
    </div>
  );
}
