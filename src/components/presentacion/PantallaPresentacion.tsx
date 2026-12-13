"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { LATIDO_PROYECCION_MS, type Direccion, type FotoPresentacion } from "@/core";
import {
  abrirCanalPresentacion,
  alCambiarPantallaCompleta,
  enPantallaCompleta,
  entrarPantallaCompleta,
  mantenerDespierta,
  salirPantallaCompleta,
  type CanalPresentacion,
} from "@/core/adaptadores";
import { precargarFuente } from "@/lib/documento";
import { Isotipo, Tecla } from "../estudio/comun";
import { Proyectada } from "./Proyectada";

const TECLAS: Record<string, Direccion> = {
  ArrowLeft: "anterior",
  ArrowUp: "anterior",
  PageUp: "anterior",
  Backspace: "anterior",
  ArrowRight: "siguiente",
  ArrowDown: "siguiente",
  PageDown: "siguiente",
  " ": "siguiente",
  End: "vivo",
};

/**
 * /vivo/presentacion · la ventana que va al proyector. No tiene estudio: recibe todo del
 * estudio abierto en esta compu y le devuelve las teclas del control remoto.
 * - Clic, F o doble clic: pantalla completa (los navegadores la piden con un gesto en esta ventana).
 * - El cursor se esconde solo; la pantalla no se duerme.
 */
export function PantallaPresentacion() {
  const [foto, setFoto] = useState<FotoPresentacion | null>(null);
  const [parciales, setParciales] = useState<Record<string, string>>({});
  const [terminada, setTerminada] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [cursor, setCursor] = useState(true);
  const [fuenteLista, setFuenteLista] = useState(false);
  const [canal, setCanal] = useState<CanalPresentacion | null>(null);

  const tieneFoto = useEffectEvent(() => foto !== null);

  useEffect(() => {
    precargarFuente().then(() => setFuenteLista(true));
    return mantenerDespierta();
  }, []);

  useEffect(() => {
    const c = abrirCanalPresentacion((m) => {
      if (m.tipo === "foto") {
        setFoto(m.foto);
        setTerminada(false);
      } else if (m.tipo === "parcial") setParciales(m.texto === null ? {} : { [m.id]: m.texto });
      else if (m.tipo === "fin") {
        setTerminada(true);
        setFoto(null);
        salirPantallaCompleta();
        // La abrió el estudio: se puede cerrar sola. Si la abrieron a mano, queda el aviso.
        window.close();
      }
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanal(c);
    const latir = () => c.enviar({ tipo: "latido", pedirFoto: !tieneFoto() });
    latir();
    const id = setInterval(latir, LATIDO_PROYECCION_MS);
    const despedir = () => c.enviar({ tipo: "adios" });
    window.addEventListener("pagehide", despedir);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", despedir);
      despedir();
      c.cerrar();
    };
  }, []);

  useEffect(() => alCambiarPantallaCompleta(() => setCompleta(enPantallaCompleta())), []);

  // Teclado y control remoto: F alterna pantalla completa; el resto mueve la slide en el estudio.
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "f" || e.key === "F") {
        if (enPantallaCompleta()) salirPantallaCompleta();
        else void entrarPantallaCompleta();
        return;
      }
      const hacia = TECLAS[e.key];
      if (!hacia) return;
      e.preventDefault();
      canal?.enviar({ tipo: "navegar", hacia });
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [canal]);

  // El cursor se va a los 2 s quieto: en el proyector no tiene nada que hacer.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const mover = () => {
      setCursor(true);
      clearTimeout(t);
      t = setTimeout(() => setCursor(false), 2000);
    };
    mover();
    window.addEventListener("pointermove", mover);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointermove", mover);
    };
  }, []);

  const agrandar = () => {
    if (!enPantallaCompleta()) void entrarPantallaCompleta();
  };

  return (
    <main
      onClick={agrandar}
      onDoubleClick={() => (enPantallaCompleta() ? salirPantallaCompleta() : agrandar())}
      className={`relative h-dvh w-full overflow-hidden bg-black select-none ${cursor ? "" : "cursor-none"}`}
    >
      {foto ? (
        <Proyectada
          lienzo={foto.lienzo}
          paleta={foto.paleta}
          parciales={parciales}
          fuenteLista={fuenteLista}
          codigo={foto.codigo}
          qr={foto.qr}
          vivo={foto.vivo}
          baseV2={foto.baseV2 ?? false}
          visual={foto.visual ?? null}
        />
      ) : (
        <SinEstudio terminada={terminada} />
      )}

      {!completa && !terminada && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            agrandar();
          }}
          className="glass-oscuro absolute bottom-6 left-1/2 z-30 flex h-12 -translate-x-1/2 items-center gap-3 rounded-full pr-3 pl-5 text-[15px] text-tinta"
        >
          Clic para pantalla completa
          <Tecla>F</Tecla>
        </button>
      )}
    </main>
  );
}

function SinEstudio({ terminada }: { terminada: boolean }) {
  return (
    <div className="absolute inset-0 grid place-items-center px-10">
      <div className="flex max-w-[640px] flex-col items-center gap-5 text-center">
        <span className="flex items-center gap-3 text-[20px] font-medium tracking-[-0.02em] text-tinta">
          <Isotipo size={26} />
          liveguide
        </span>
        <p className="text-[clamp(28px,3vw,44px)] leading-tight font-extralight tracking-[-0.035em] text-tinta">
          {terminada ? "La presentación terminó." : "Esperando al estudio…"}
        </p>
        <p className="text-[16px] leading-snug text-tinta-2">
          {terminada
            ? "Podés cerrar esta ventana."
            : "Esta ventana muestra las slides en el proyector. Abrí el estudio en esta misma compu y tocá «Presentar» (P)."}
        </p>
      </div>
    </div>
  );
}
