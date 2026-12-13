"use client";

import { useEffect, useEffectEvent } from "react";
import { publicoDisponible } from "@/lib/publico";
import { Cerrar, PuntoConexion, Tecla, type Conexion } from "./estudio/comun";
import { useCompacto } from "./estudio/pantalla";
import { QrCharla } from "./qr/QrCharla";

type Props = {
  codigo: string | null;
  conexion: Conexion;
  alCerrar: () => void;
};

const textoConexion: Record<Conexion, string> = {
  apagado: "Sin conexión con el público",
  conectando: "Conectando con el público…",
  conectado: "Listo para recibir al público",
  error: "No se pudo conectar con el público",
};

/**
 * QR a pantalla completa sobre el tablero, para proyectar desde esta misma compu.
 * Fondo opaco (nada de cristal sobre cristal): el QR tiene que leerse a 20 m.
 */
export function PanelPublico({ codigo, conexion, alCerrar }: Props) {
  // Estable: si el listener se re-registra en cada render, un render síncrono a mitad
  // del keydown lo saca de la lista y el Esc se pierde.
  const compacto = useCompacto();
  const cerrar = useEffectEvent(() => alCerrar());
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label="Entrar desde el celular" className="absolute inset-0 z-[60] flex flex-col bg-noche">
      <header
        className="absolute top-0 right-0 left-0 z-10 flex h-16 items-center justify-between gap-4 px-4 md:left-auto md:justify-end md:gap-6 md:px-6"
        style={{ marginTop: "env(safe-area-inset-top, 0px)" }}
      >
        <span className="dato flex min-w-0 items-center gap-2 text-tinta-2">
          <PuntoConexion conexion={conexion} />
          <span className="truncate">{textoConexion[conexion]}</span>
        </span>
        <button
          type="button"
          onClick={alCerrar}
          className="flex h-11 shrink-0 items-center gap-2.5 rounded-full bg-white/10 pr-3 pl-4 text-[14px] text-tinta transition-colors hover:bg-white/15"
        >
          {compacto ? "Cerrar" : "Volver a la charla"}
          {!compacto && <Tecla>Esc</Tecla>}
          <Cerrar />
        </button>
      </header>
      {publicoDisponible && codigo ? (
        compacto ? (
          // En el celular el QR se muestra a quien está al lado: placa grande, código y dirección.
          <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-6 pt-20 pb-8">
            <div className="w-full max-w-[320px]">
              <p className="mb-5 text-center text-[26px] leading-tight font-extralight tracking-[-0.03em]">Escaneá para seguir la charla</p>
              <QrCharla codigo={codigo} acciones={false} />
            </div>
          </div>
        ) : (
          <div className="h-full min-h-0 w-full">
            <QrCharla codigo={codigo} variante="proyector" aura={false} />
          </div>
        )
      ) : (
        <div className="grid flex-1 place-items-center p-10 text-center text-[19px] leading-relaxed text-tinta-2">
          Público desactivado: faltan las claves de Supabase. La charla se ve solo en esta pantalla.
        </div>
      )}
    </div>
  );
}
