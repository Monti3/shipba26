"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { esquemaPantallas, nombrePantalla, pantallaSugerida, type Pantalla } from "@/core";
import {
  atajoParaExtender,
  atajoParaMover,
  hayOtraPantalla,
  leerPantallas,
  releerPantallas,
  sistema,
  type Sistema,
} from "@/core/adaptadores";
import { Presentar } from "@/design/icons";
import { Cerrar, Tecla } from "../estudio/comun";
import type { Presentacion } from "./usePresentacion";

type Lectura = { tipo: "buscando" } | { tipo: "pantallas"; pantallas: Pantalla[] } | { tipo: "sin-api" } | { tipo: "sin-permiso" };

/**
 * «¿Dónde presentamos?»: las pantallas conectadas dibujadas como están en el escritorio,
 * con la sugerida (proyector, TV) ya elegida. Una tecla por pantalla (1–9), Esc para cerrar.
 * Sin la API (Safari, Firefox) o sin permiso: ventana aparte + el atajo de Windows o macOS.
 */
export function ElegirPantalla({ presentacion }: { presentacion: Presentacion }) {
  const [lectura, setLectura] = useState<Lectura>({ tipo: "buscando" });
  const [bloqueada, setBloqueada] = useState(false);
  const [so] = useState<Sistema>(() => (typeof navigator === "undefined" ? "otro" : sistema()));

  useEffect(() => {
    let vigente = true;
    let soltar = () => {};
    leerPantallas().then((r) => {
      if (!vigente) return;
      if (r.tipo !== "pantallas") return setLectura(r);
      setLectura(r);
      // Si enchufan el proyector con el cuadro abierto, aparece solo.
      soltar = r.alCambiar(() => void releerPantallas().then((pantallas) => vigente && setLectura({ tipo: "pantallas", pantallas })));
    });
    return () => {
      vigente = false;
      soltar();
    };
  }, []);

  const pantallas = lectura.tipo === "pantallas" ? lectura.pantallas : [];
  const sugerida = pantallaSugerida(pantallas);
  const [elegida, setElegida] = useState<string | null>(null);
  const marcada = pantallas.find((p) => p.id === elegida) ?? sugerida ?? null;

  const ir = (p: Pantalla | null) => {
    if (p?.actual) return presentacion.presentarAqui();
    const nombre = p ? nombrePantalla(p, pantallas.indexOf(p)) : "otra ventana";
    setBloqueada(!presentacion.presentarEn(p, nombre));
  };

  const alTecla = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      presentacion.elegir(false);
      return;
    }
    const n = Number(e.key);
    const destino = n >= 1 && n <= pantallas.length ? pantallas[n - 1] : e.key === "Enter" && marcada && !(e.target as HTMLElement).closest("button") ? marcada : null;
    if (!destino) return;
    e.stopPropagation();
    e.preventDefault();
    ir(destino);
  });
  useEffect(() => {
    const fn = (e: KeyboardEvent) => alTecla(e);
    window.addEventListener("keydown", fn, true);
    return () => window.removeEventListener("keydown", fn, true);
  }, []);

  const unaSola = lectura.tipo === "pantallas" && pantallas.length < 2;
  const extendida = typeof window === "undefined" ? null : hayOtraPantalla();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-presentar"
      className="fixed inset-0 z-[80] grid place-items-center bg-black/80 p-5"
      onClick={() => presentacion.elegir(false)}
    >
      <div className="plano relative max-h-full w-full max-w-[720px] overflow-y-auto rounded-[28px] p-7 md:p-9" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => presentacion.elegir(false)} aria-label="Cerrar" className="boton boton-icono absolute top-5 right-5 size-11 p-0">
          <Cerrar size={18} />
        </button>

        <p className="dato flex items-center gap-2 text-tinta-2">
          <Presentar size={16} />
          Modo presentación
        </p>
        <h2 id="titulo-presentar" className="mt-3 text-[clamp(30px,4vw,42px)] leading-none font-extralight tracking-[-0.045em]">
          ¿Dónde presentamos?
        </h2>
        <p className="mt-3 max-w-[540px] text-[15px] leading-snug text-tinta-2">
          Las slides van a pantalla completa en la pantalla que elijas. Acá queda el estudio con tus subtítulos, la cámara y los controles.
        </p>

        {presentacion.destino && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-[18px] border border-white/30 px-4 py-3">
            <span className="relative grid size-2 place-items-center">
              <span className="absolute size-2 animate-ping rounded-full bg-tinta/50" />
              <span className="size-2 rounded-full bg-tinta" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[15px]">
              Presentando en «{presentacion.destino.tipo === "aqui" ? "esta pantalla" : presentacion.destino.nombre}»
              {presentacion.destino.tipo === "ventana" && !presentacion.conectada && <span className="text-tinta-3"> · esperando la ventana</span>}
            </span>
            <button type="button" onClick={presentacion.detener} className="boton boton-ch">
              Dejar de presentar
            </button>
          </div>
        )}

        <div className="mt-7">
          {lectura.tipo === "buscando" && <p className="dato py-10 text-center text-tinta-3">Buscando pantallas…</p>}

          {lectura.tipo === "pantallas" && !unaSola && (
            <>
              <Esquema pantallas={pantallas} marcada={marcada?.id ?? null} alElegir={(p) => setElegida(p.id)} alConfirmar={ir} />
              <ul className="mt-5 flex flex-col gap-2">
                {pantallas.map((p, i) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => ir(p)}
                      onFocus={() => setElegida(p.id)}
                      onPointerEnter={() => setElegida(p.id)}
                      className={`flex min-h-14 w-full items-center gap-4 rounded-[18px] border px-4 text-left transition-colors ${
                        p.id === marcada?.id ? "border-white/40 bg-white/8" : "border-linea hover:bg-white/5"
                      }`}
                    >
                      <Tecla>{i + 1}</Tecla>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px]">{nombrePantalla(p, i)}</span>
                        <span className="dato mt-0.5 block text-tinta-3">
                          {p.ancho} × {p.alto}
                          {p.actual ? " · acá está el estudio" : p.interna ? " · integrada" : ""}
                          {p.id === sugerida?.id ? " · sugerida" : ""}
                        </span>
                      </span>
                      <span className={`text-[14px] ${p.id === marcada?.id ? "text-tinta" : "text-tinta-3"}`}>{p.actual ? "Tapar el estudio" : "Presentar acá"}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {marcada && (
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => ir(marcada)} className="boton-primario boton-g">
                    Presentar en «{nombrePantalla(marcada, pantallas.indexOf(marcada))}»
                    <Tecla>↵</Tecla>
                  </button>
                </div>
              )}
            </>
          )}

          {(unaSola || lectura.tipo === "sin-api" || lectura.tipo === "sin-permiso") && (
            <Alternativa
              motivo={
                lectura.tipo === "sin-permiso"
                  ? `El navegador no dio permiso para ver tus pantallas. Activalo en el ícono de la izquierda de la barra de direcciones › «Administración de ventanas», o abrí una ventana y llevala a mano: ${atajoParaMover(so)}`
                  : lectura.tipo === "sin-api"
                    ? `Este navegador no deja elegir la pantalla (sí Chrome y Edge). Abrimos una ventana: ${atajoParaMover(so)} Después, clic en ella para pantalla completa.`
                    : `Hay una sola pantalla${extendida === false ? "" : " disponible"}. Si el proyector está en espejo, pasalo a extendido: ${atajoParaExtender(so)}`
              }
              primeroAqui={unaSola}
              alAqui={presentacion.presentarAqui}
              alVentana={() => ir(null)}
            />
          )}

          {bloqueada && (
            <p role="alert" className="mt-4 text-[14px] text-tinta">
              El navegador bloqueó la ventana. Permití las ventanas emergentes de este sitio y probá de nuevo.
            </p>
          )}
        </div>

        <p className="dato mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-linea pt-5 text-tinta-3">
          <span className="flex items-center gap-1.5">
            <Tecla>←</Tecla>
            <Tecla>→</Tecla>
            mover la slide
          </span>
          <span className="flex items-center gap-1.5">
            <Tecla>Fin</Tecla>
            volver al vivo
          </span>
          <span className="flex items-center gap-1.5">
            <Tecla>P</Tecla>
            presentar
          </span>
          <span>El control remoto también sirve.</span>
        </p>
      </div>
    </div>
  );
}

/** Las pantallas como están en el escritorio. La del estudio, punteada; la elegida, blanca. */
function Esquema({
  pantallas,
  marcada,
  alElegir,
  alConfirmar,
}: {
  pantallas: Pantalla[];
  marcada: string | null;
  alElegir: (p: Pantalla) => void;
  alConfirmar: (p: Pantalla) => void;
}) {
  const { cajas, alto } = esquemaPantallas(pantallas);
  // Caja de 100 × (alto·100) con aire: se escala para entrar en una franja de 180 px.
  const aire = 4;
  return (
    <svg
      viewBox={`${-aire} ${-aire} ${100 + aire * 2} ${alto * 100 + aire * 2}`}
      className="mx-auto block max-h-[min(180px,22vh)] w-full"
      role="group"
      aria-label="Disposición de las pantallas"
    >
      {cajas.map((c, i) => {
        const p = pantallas[i];
        const activa = c.id === marcada;
        const x = c.x * 100 + 0.8;
        const y = c.y * 100 + 0.8;
        const w = c.w * 100 - 1.6;
        const h = c.h * 100 - 1.6;
        return (
          <g key={c.id} className="cursor-pointer" onPointerEnter={() => alElegir(p)} onClick={() => alConfirmar(p)}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={1.6}
              fill={activa ? "#f4f4f4" : "#0a0a0a"}
              stroke={activa ? "#f4f4f4" : "rgb(255 255 255 / .3)"}
              strokeWidth={0.35}
              strokeDasharray={p.actual && !activa ? "1 1" : undefined}
              style={{ transition: "fill 160ms ease" }}
            />
            <text
              x={x + w / 2}
              y={y + h / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={Math.min(6, h / 4)}
              fill={activa ? "#000" : "#a0a0a0"}
              style={{ fontFamily: "var(--font-mono)" }}
            >
              {p.actual ? "Estudio" : i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Alternativa({ motivo, primeroAqui, alAqui, alVentana }: { motivo: string; primeroAqui: boolean; alAqui: () => void; alVentana: () => void }) {
  const aqui = (
    <button key="aqui" type="button" onClick={alAqui} className={primeroAqui ? "boton-primario boton-g" : "boton boton-g"}>
      En esta pantalla
    </button>
  );
  const ventana = (
    <button key="ventana" type="button" onClick={alVentana} className={primeroAqui ? "boton boton-g" : "boton-primario boton-g"}>
      Abrir ventana de presentación
    </button>
  );
  return (
    <div>
      <p className="max-w-[560px] text-[15px] leading-snug text-tinta">{motivo}</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">{primeroAqui ? [aqui, ventana] : [ventana, aqui]}</div>
    </div>
  );
}
