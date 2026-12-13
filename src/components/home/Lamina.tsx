"use client";

import { useId, useState } from "react";

/**
 * Una slide como las que toca el público: se mueve un control y el dibujo responde.
 * Está hecha a mano (las de una charla las escribe el motor), por eso no lleva el
 * anillo punteado de «generado».
 */

const LIMITE = 15;
const MAX = 24;

export function Lamina() {
  const id = useId();
  const [a, setA] = useState(9);
  const perdida = a > LIMITE;
  const fuerza = perdida ? Math.max(0.32, 1 - (a - LIMITE) * 0.075) : 0.12 + (a / LIMITE) * 0.88;

  const arriba = perdida
    ? `M0 70 C70 ${70 - a * 1.5} 120 ${44 - a} 190 ${40 - a * 0.5} S290 ${34 - a * 0.2} 320 ${34 - a * 0.2}`
    : `M0 70 C80 ${70 - a * 1.6} 150 ${50 - a * 1.2} 248 ${94 + a * 1.3} L320 ${100 + a * 2.4}`;
  const abajo = `M0 124 C90 ${128 + a * 0.5} 180 ${130 + a} 320 ${122 + a * 2}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-linea bg-noche-2">
      <svg viewBox="0 0 320 180" className="block aspect-video w-full" role="img" aria-label={`Un ala a ${a} grados. ${perdida ? "El flujo se despegó: entra en pérdida." : "El flujo sigue pegado: sustenta."}`}>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M40 100H280" stroke="var(--color-tinta-3)" strokeDasharray="2 5" />
          <g stroke="var(--color-menta)" strokeWidth="1.5" strokeDasharray="2 5">
            <path d={arriba} />
            <path d={abajo} />
            <g opacity={perdida ? 1 : 0} className="transition-opacity duration-300">
              <path d="M214 74c10-14 32-8 30 8s-24 16-24 2 14-12 14-2" />
              <path d="M262 96c8-10 26-6 24 6s-20 12-19 1" />
            </g>
          </g>
          <g transform={`rotate(${a} 160 100)`}>
            <path d="M88 99C108 74 196 72 238 102 194 108 122 109 88 99Z" stroke="var(--color-tinta)" strokeWidth="1.5" fill="var(--color-noche-2)" />
          </g>
          <g stroke="var(--color-lima)" strokeWidth="1.5">
            <path d={`M160 78V${78 - fuerza * 62}`} />
            <path d={`M154 ${85 - fuerza * 62}l6-7 6 7`} />
          </g>
        </g>
      </svg>

      <div className="flex flex-col gap-3 border-t border-linea px-4 py-4 md:px-5">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor={id} className="text-[17px] font-light text-tinta">
            {perdida ? "Entra en pérdida" : "Sustenta"}
          </label>
          <span className="dato text-tinta-2">Ángulo {a}°</span>
        </div>
        <input
          id={id}
          type="range"
          min={0}
          max={MAX}
          value={a}
          onChange={(e) => setA(Number(e.target.value))}
          aria-valuetext={`${a} grados`}
          className="h-8 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-lima [&::-moz-range-track]:h-0.5 [&::-moz-range-track]:bg-white/20 [&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--color-lima)_var(--lleno),rgb(255_255_255/0.2)_var(--lleno))] [&::-webkit-slider-thumb]:-mt-[11px] [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-lima"
          style={{ ["--lleno" as string]: `${(a / MAX) * 100}%` }}
        />
        <p className="text-[14px] leading-relaxed text-tinta-3">Mové el ángulo del ala. Así se toca una slide desde el celular.</p>
      </div>
    </div>
  );
}
