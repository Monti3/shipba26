"use client";

import { useEffect, useEffectEvent } from "react";
import { publicoDisponible } from "@/lib/publico";
import { Cerrar, PuntoConexion, Tecla, type Conexion } from "./estudio/comun";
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
      <header className="absolute top-0 right-0 z-10 flex h-16 items-center gap-6 px-6">
        <span className="dato flex items-center gap-2 text-tinta-3">
          <PuntoConexion conexion={conexion} />
          {textoConexion[conexion]}
        </span>
        <button type="button" onClick={alCerrar} className="flex items-center gap-2.5 rounded-full py-2 pr-2 pl-4 text-[14px] text-tinta-2 transition-colors hover:text-tinta">
          Volver al tablero <Tecla>Esc</Tecla>
          <Cerrar />
        </button>
      </header>
      {publicoDisponible && codigo ? (
        <div className="h-full min-h-0 w-full">
          <QrCharla codigo={codigo} variante="proyector" aura={false} />
        </div>
      ) : (
        <div className="grid flex-1 place-items-center p-10 text-center text-[19px] leading-relaxed text-tinta-2">
          Público desactivado: faltan las claves de Supabase. La charla se ve solo en esta pantalla.
        </div>
      )}
    </div>
  );
}
