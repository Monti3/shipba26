"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Generado } from "@/design/icons";

const frases = [
  "La sangre ya no puede pasar, así que le abrimos un camino nuevo.",
  "Tomamos un vaso del propio paciente y lo usamos de puente.",
  "En seis semanas, el corazón vuelve a recibir todo el oxígeno.",
];

const MS_PALABRA = 260;
const MS_PAUSA = 2600;

/**
 * Subtítulos de una charla escribiéndose en vivo. Al cerrar cada idea
 * aparece la señal de lo que LiveGuide hizo con ella.
 */
const MQ = "(prefers-reduced-motion: reduce)";
const suscribir = (cb: () => void) => {
  const m = window.matchMedia(MQ);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function SubtitulosVivos() {
  const quieto = useSyncExternalStore(suscribir, () => window.matchMedia(MQ).matches, () => false);
  const [frase, setFrase] = useState(0);
  const [paso, setN] = useState(0);
  const palabras = frases[frase].split(" ");
  const n = quieto ? palabras.length : paso;
  const cerrada = n >= palabras.length;

  useEffect(() => {
    if (quieto) return;
    const id = setTimeout(
      () => {
        if (n < palabras.length) setN(n + 1);
        else {
          setFrase((frase + 1) % frases.length);
          setN(0);
        }
      },
      n < palabras.length ? MS_PALABRA : MS_PAUSA,
    );
    return () => clearTimeout(id);
  }, [n, frase, palabras.length, quieto]);

  return (
    <div className="border-t border-white/15 pt-5">
      <div className="dato flex flex-wrap items-center gap-x-3 gap-y-1 text-tinta-2">
        <span className="flex items-center gap-2 text-tinta">
          <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
          En vivo
        </span>
        <span>Lucía Ferrari · Cirugía cardíaca</span>
      </div>
      <p aria-live="off" className="mt-3 min-h-[2.6em] max-w-[900px] text-[clamp(20px,2.2vw,28px)] leading-[1.3] font-light tracking-[-0.015em]">
        {palabras.map((p, i) => (
          <span
            key={`${frase}-${i}`}
            className={`transition-opacity duration-300 ${i < n ? "opacity-100" : "opacity-0"} ${
              i === n - 1 && !cerrada ? "underline decoration-lima decoration-2 underline-offset-[7px]" : ""
            }`}
          >
            {p}{" "}
          </span>
        ))}
      </p>
      <p
        className={`dato mt-2 flex items-center gap-2 text-menta transition-opacity duration-500 ${cerrada ? "opacity-100" : "opacity-0"}`}
      >
        <Generado size={14} />
        Slide generada · reel cortado
      </p>
    </div>
  );
}
