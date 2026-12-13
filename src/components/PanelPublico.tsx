"use client";

import { useEffect, useEffectEvent } from "react";
import { publicoDisponible } from "@/lib/publico";
import { Cerrar, Isotipo, PuntoConexion, Tecla, type Conexion } from "./estudio/comun";
import { useQR } from "./estudio/useQR";

type Props = {
  codigo: string | null;
  conexion: Conexion;
  alCerrar: () => void;
  /** La charla ya empezó: se marca «En vivo» arriba. */
  enVivo?: boolean;
};

const textoConexion: Record<Conexion, string> = {
  apagado: "Sin conexión con el público",
  conectando: "Conectando con el público…",
  conectado: "Listo para recibir al público",
  error: "No se pudo conectar con el público",
};

/** Para proyectar: QR grande, dirección corta y código legible desde el fondo de la sala. */
export function PanelPublico({ codigo, conexion, alCerrar, enVivo = false }: Props) {
  const { url, qr } = useQR(publicoDisponible ? codigo : null);

  // Estable: si el listener se re-registra en cada render, un render síncrono a mitad
  // del keydown lo saca de la lista y el Esc se pierde.
  const cerrar = useEffectEvent(() => alCerrar());
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label="Entrar desde el celular" className="absolute inset-0 z-[60] flex flex-col bg-noche/95 backdrop-blur-xl">
      <header className="flex h-20 shrink-0 items-center gap-3 px-8">
        <Isotipo size={26} />
        <span className="text-[19px] font-medium tracking-[-0.02em]">liveguide</span>
        {enVivo && (
          <span className="dato ml-3 flex items-center gap-2 text-tinta">
            <span className="size-2 rounded-full bg-vivo" />
            En vivo
          </span>
        )}
        <button type="button" onClick={alCerrar} className="ml-auto flex items-center gap-2.5 rounded-full py-2 pr-2 pl-4 text-[14px] text-tinta-2 transition-colors hover:text-tinta">
          Volver al tablero <Tecla>Esc</Tecla>
          <Cerrar />
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col items-center justify-center gap-12 px-8 pb-20 md:flex-row md:gap-20">
        {publicoDisponible && qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`QR para entrar a la charla ${codigo}`} className="aspect-square w-[min(56vh,460px)] shrink-0 rounded-[32px]" />
        ) : (
          <div className="grid aspect-square w-[min(56vh,460px)] shrink-0 place-items-center rounded-[32px] border border-linea p-10 text-center text-[17px] leading-relaxed text-tinta-2">
            {publicoDisponible ? "Generando el código…" : "Público desactivado: faltan las claves de Supabase. La charla se ve solo en esta pantalla."}
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-6">
          <p className="dato text-tinta-3">Seguila desde el celular</p>
          <p className="text-[clamp(44px,5.4vw,84px)] leading-[0.94] font-extralight tracking-[-0.045em]">
            Escaneá y llevate
            <br />
            la charla.
          </p>
          <p className="max-w-[40ch] text-[clamp(16px,1.3vw,19px)] leading-relaxed text-tinta-2">
            Las slides en vivo, los subtítulos y un reel de cada idea, en tu mano.
          </p>
          {url && (
            <div className="mt-2 flex flex-col gap-1">
              <span className="dato text-tinta-3">O entrá a</span>
              <span className="font-mono text-[clamp(18px,1.7vw,26px)] text-lima">{url.replace(/^https?:\/\//, "")}</span>
            </div>
          )}
          <p className="dato flex items-center gap-2 text-tinta-2">
            <PuntoConexion conexion={conexion} />
            {textoConexion[conexion]}
          </p>
        </div>
      </div>
    </div>
  );
}
