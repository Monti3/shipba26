"use client";

import { useEffect, useState } from "react";
import { BandejaReels } from "@/components/estudio/BandejaReels";
import { pedirPortada, usePortada } from "@/lib/portadas";
import type { ReelVivo } from "@/lib/vivo";

const reel = (n: number, titulo: string, texto: string, tema: string, tipoSlide: string): ReelVivo & { tema: string; tipoSlide: string } => ({
  id: `lab-${n}`,
  titulo,
  url: `/fixtures/clip-prueba-${n}.mp4`,
  tipo: "video/mp4",
  duracionMs: 18_000 + n * 7_000,
  texto,
  blob: new Blob(),
  tema,
  tipoSlide,
});

const REELS = [
  reel(1, "La memoria es un músculo que se entrena", "Cada vez que recordás algo, tu cerebro lo reconstruye. Por eso repasar espaciado funciona mejor que releer.", "Aprendizaje", "concepto"),
  reel(2, "Por qué la luz se curva cerca de una estrella", "La masa deforma el espacio-tiempo y la luz sigue esa curva. Eddington lo midió en un eclipse en 1919.", "Relatividad", "mecanismo"),
  reel(3, "Del prototipo al producto en 48 horas", "Primero un boceto que funcione, después medir con usuarios reales y recién ahí pulir.", "Producto", "proceso"),
];

/**
 * Prueba de punta a punta sin cámara: pide las portadas de tres reels de muestra
 * (con LIVEGUIDE_PORTADA_SIMULADA=1 no gasta nada) y las muestra en la bandeja real.
 */
export function LabPortadas() {
  const [abierta, setAbierta] = useState(true);
  useEffect(() => {
    for (const r of REELS) void pedirPortada(r);
  }, []);
  return (
    <main className="relative min-h-dvh bg-noche p-8 text-tinta">
      <h1 className="text-[28px] font-extralight">Portadas de reels</h1>
      <p className="dato mt-2 text-tinta-3">/api/portada · título compuesto en el navegador</p>
      <div className="mt-8 flex gap-6">
        {REELS.map((r) => (
          <Grande key={r.id} id={r.id} />
        ))}
      </div>
      {abierta && <BandejaReels reels={REELS} subidas={{}} publicoActivo={false} alCortar={() => {}} alCerrar={() => setAbierta(false)} />}
    </main>
  );
}

function Grande({ id }: { id: string }) {
  const p = usePortada(id);
  return (
    <figure className="w-[270px]">
      <div className="anillo-ia aspect-[9/16] overflow-hidden rounded-2xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p?.estado === "lista" && <img src={p.url} alt="" data-portada={id} className="h-full w-full object-cover" />}
      </div>
      <figcaption className="dato mt-2 text-tinta-3">
        {p?.estado === "lista" ? (p.simulada ? "Imagen de prueba (simulada)" : p.modelo) : p?.estado === "error" ? p.mensaje : "Portada…"}
      </figcaption>
    </figure>
  );
}
