"use client";

import { useEffect, useState } from "react";
import { Marca } from "@/components/home/Marca";
import { MePerdi, type Momento } from "@/components/publico/MePerdi";
import type { Subtitulo } from "@/lib/publico";

/** Página de prueba: una charla simulada para probar «Me perdí» sin estudio, cámara ni Supabase. */

const MOMENTOS: Momento[] = [
  {
    id: "3",
    titulo: "Un error nunca frena la charla",
    idea: "Cada visual corre aislada: si una falla, el resto sigue andando.",
    texto:
      "El código lo escribe un modelo, así que puede salir mal. Por eso cada visual corre en su propia caja, separada de todo lo demás. Si una se rompe, la charla sigue como si nada.",
    url: "/fixtures/clip-prueba-3.mp4",
    duracionMs: 16000,
  },
  {
    id: "2",
    titulo: "Entiende la idea, no las palabras",
    idea: "El motor espera a entender qué se explica antes de mostrar algo.",
    texto:
      "No buscamos palabras clave. Un modelo sigue el hilo de lo que digo y decide si vale la pena mostrar algo, o si es mejor no interrumpir.",
    url: "/fixtures/clip-prueba-2.mp4",
    duracionMs: 14000,
  },
  {
    id: "1",
    titulo: "La voz se vuelve texto al instante",
    idea: "Todo arranca con la transcripción en tiempo real.",
    texto:
      "Lo primero es escuchar. Mi voz se transcribe mientras hablo, palabra por palabra, y ese texto alimenta todo lo que viene después.",
    url: "/fixtures/clip-prueba-1.mp4",
    duracionMs: 15000,
  },
];

const EN_VIVO = [
  "Ahora veamos qué pasa con cada idea cuando termina.",
  "El sistema detecta que cambié de tema y corta el video justo ahí.",
  "Ese clip llega a sus celulares unos segundos después.",
  "Y queda guardado en el mapa de la charla, junto a su visual.",
  "Así, el que llegó tarde puede ponerse al día sin preguntarle a nadie.",
];

/** Escribe las frases palabra por palabra, al ritmo de alguien hablando. */
function useCharlaSimulada(): Subtitulo {
  const [paso, setPaso] = useState({ frase: 0, palabras: 1 });
  useEffect(() => {
    const reloj = setInterval(
      () =>
        setPaso(({ frase, palabras }) =>
          // Unas palabras de más hacen de pausa entre frases.
          palabras < EN_VIVO[frase].split(" ").length + 3
            ? { frase, palabras: palabras + 1 }
            : { frase: (frase + 1) % EN_VIVO.length, palabras: 1 },
        ),
      380,
    );
    return () => clearInterval(reloj);
  }, []);
  return {
    final: EN_VIVO[(paso.frase + EN_VIVO.length - 1) % EN_VIVO.length],
    parcial: EN_VIVO[paso.frase].split(" ").slice(0, paso.palabras).join(" "),
  };
}

export default function PruebaMePerdi() {
  const sub = useCharlaSimulada();
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="relative mx-auto flex h-dvh max-w-[480px] flex-col overflow-hidden bg-noche">
      <main className="flex flex-1 flex-col px-5 pt-[max(env(safe-area-inset-top),16px)]">
        <header className="flex items-center justify-between">
          <Marca />
          <span className="dato flex items-center gap-2">
            <span className="size-1.5 animate-pulse rounded-full bg-vivo" />
            En vivo <span className="text-tinta-3">· prueba</span>
          </span>
        </header>
        <p className="mt-16 text-[28px] leading-snug font-light">
          <span className="text-tinta-3">{sub.final} </span>
          <span>{sub.parcial}</span>
        </p>
      </main>
      <div className="px-5 pb-[max(env(safe-area-inset-bottom),20px)]">
        <button type="button" onClick={() => setAbierto(true)} className="h-16 w-full rounded-full bg-lima text-[19px] font-medium text-noche">
          Me perdí
        </button>
      </div>
      {abierto && <MePerdi momentos={MOMENTOS} sub={sub} alCerrar={() => setAbierto(false)} />}
    </div>
  );
}
