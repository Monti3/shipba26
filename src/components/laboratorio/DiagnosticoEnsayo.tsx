"use client";

import { useMemo, useState } from "react";
import { contadoresVacios, resumirCorrida, type Estadistica, type ResumenCorrida } from "@/core/dominio/diagnostico";
import type { Ensayo, EstadoLab } from "@/lib/ensayo/ensayo";
import { Cerrar } from "@/design/icons";

const ms = (v: number | null) => (v === null ? "—" : `${(v / 1000).toFixed(2).replace(".", ",")} s`);
const fila = (e: Estadistica) => `${ms(e.p50)} · ${ms(e.p95)} · ${ms(e.max)} · n ${e.n}`;

/**
 * Vista de diagnóstico discreta: p50 · p95 · máx · n por etapa, cobertura, genéricas, contadores.
 * Exporta un JSON local sin claves ni transcripción (salvo que se pida explícitamente).
 */
export function DiagnosticoEnsayo({ lab, ensayo, alCerrar }: { lab: EstadoLab; ensayo: Ensayo; alCerrar: () => void }) {
  const [conTexto, setConTexto] = useState(false);
  const resumenes: ResumenCorrida[] = useMemo(() => {
    if (lab.comparacion.resumenes.length) return lab.comparacion.resumenes;
    const corridas = [...new Set(lab.mediciones.map((m) => m.corrida))];
    const c = lab.canal.estado.contadores ?? contadoresVacios();
    return corridas.map((x) => resumirCorrida(x, lab.mediciones, c));
  }, [lab.comparacion.resumenes, lab.mediciones, lab.canal]);

  const exportar = () => {
    const datos = ensayo.diagnostico(conTexto);
    const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `diagnostico-ensayo-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section
      aria-label="Diagnóstico del ensayo"
      data-testid="diagnostico"
      className="absolute top-4 left-4 z-20 max-h-[calc(100%-2rem)] w-[min(720px,calc(100%-2rem))] overflow-auto rounded-xl border border-linea bg-noche-2/95 p-4 font-mono text-[11px] text-tinta-2 backdrop-blur"
    >
      <header className="mb-3 flex items-center gap-2">
        <h2 className="text-[12px] font-medium text-tinta">Diagnóstico</h2>
        <span className="text-tinta-3">
          {lab.proveedor === "simulado" ? "proveedor simulado" : lab.proveedor} · {lab.velocidad}×
        </span>
        <button type="button" className="ml-auto text-tinta-3 hover:text-tinta" onClick={alCerrar} aria-label="Cerrar el diagnóstico">
          <Cerrar size={14} />
        </button>
      </header>
      {lab.comparacion.estado !== "inactiva" && (
        <p className="mb-2 text-tinta-3" data-testid="estado-comparacion">
          comparación {lab.comparacion.estado}
          {lab.comparacion.corrida ? ` · corrida ${lab.comparacion.corrida}` : ""} · {lab.comparacion.segmentos} frases · A = V1 · B = V2
        </p>
      )}
      {!resumenes.length && <p className="text-tinta-3">Sin lecturas todavía. Escuchá una charla o compará con V1.</p>}
      {resumenes.length > 0 && (
        <table className="w-full border-collapse text-left" data-testid="tabla-diagnostico">
          <thead className="text-tinta-3">
            <tr>
              <th className="w-[150px] py-1 pr-2 font-normal">p50 · p95 · máx · n</th>
              {resumenes.map((r) => (
                <th key={r.corrida} className="py-1 pr-2 font-normal">
                  {r.corrida === "A" ? "A · V1" : r.corrida === "B" ? "B · V2" : r.corrida}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums [&_td]:py-0.5 [&_td]:pr-2 [&_th]:py-0.5 [&_th]:pr-2 [&_th]:font-normal [&_th]:text-tinta-3">
            <Fila t="final → 1.er cambio" r={resumenes} f={(x) => fila(x.total)} />
            <Fila t="ASR" r={resumenes} f={(x) => fila(x.asr)} />
            <Fila t="espera" r={resumenes} f={(x) => fila(x.espera)} />
            <Fila t="modelo (ida y vuelta)" r={resumenes} f={(x) => fila(x.modelo)} />
            <Fila t="servidor" r={resumenes} f={(x) => fila(x.servidor)} />
            <Fila t="render" r={resumenes} f={(x) => fila(x.render)} />
            <Fila t="meta ≤3 s · ≤6 s" r={resumenes} f={(x) => `${x.meta.mediana === null ? "—" : x.meta.mediana ? "sí" : "no"} · ${x.meta.p95 === null ? "—" : x.meta.p95 ? "sí" : "no"}`} />
            <Fila t="lecturas · cobertura" r={resumenes} f={(x) => `${x.lecturas} · ${x.cobertura === null ? "—" : `${Math.round(x.cobertura * 100)} %`}`} />
            <Fila t="slide genérica" r={resumenes} f={(x) => String(x.genericas)} />
            <Fila t="dibujo" r={resumenes} f={(x) => Object.entries(x.dibujos).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"} />
            <Fila t="director · artista" r={resumenes} f={(x) => `${x.contadores.director} · ${x.contadores.artista}`} />
            <Fila t="errores · descartes" r={resumenes} f={(x) => `${x.contadores.errores} · ${x.contadores.descartes}`} />
            <Fila t="páginas · cierres" r={resumenes} f={(x) => `${x.contadores.paginas} · ${x.contadores.cierres}`} />
            <Fila t="cortes de reel (vivo)" r={resumenes} f={(x) => String(x.contadores.cortes)} />
            <Fila t="caché leída (tok)" r={resumenes} f={(x) => String(x.cacheLeidos)} />
          </tbody>
        </table>
      )}
      <footer className="mt-3 flex items-center gap-3">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={conTexto} onChange={(e) => setConTexto(e.target.checked)} /> incluir transcripción
        </label>
        <button type="button" className="boton ml-auto h-8" onClick={exportar}>
          Exportar JSON
        </button>
      </footer>
      <p className="mt-2 text-tinta-3">
        Base: performance.now() de esta pestaña. RAF/lg:frame aproximan la presentación. Con audio de pestaña el ASR no se puede medir.
      </p>
    </section>
  );
}

function Fila({ t, r, f }: { t: string; r: ResumenCorrida[]; f: (x: ResumenCorrida) => string }) {
  return (
    <tr>
      <th scope="row">{t}</th>
      {r.map((x) => (
        <td key={x.corrida} className="whitespace-nowrap text-tinta">
          {f(x)}
        </td>
      ))}
    </tr>
  );
}
