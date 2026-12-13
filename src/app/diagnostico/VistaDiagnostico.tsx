"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { leerRegistro, limpiarRegistro, resumirLatencias, suscribirRegistro, type Evento } from "@/observabilidad/registro";

const VACIO: readonly Evento[] = [];
const hora = (t: number) => new Date(t).toLocaleTimeString("es-AR", { hour12: false });
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`);

export function VistaDiagnostico() {
  const eventos = useSyncExternalStore(suscribirRegistro, leerRegistro, () => VACIO);
  const resumen = resumirLatencias(eventos);
  const recientes = [...eventos].reverse();
  const fallas = eventos.filter((e) => e.tipo === "error" || e.tipo === "slide").length;

  const descargar = () => {
    const blob = new Blob([JSON.stringify(eventos, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `liveguide-registro-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <main className="mx-auto min-h-dvh max-w-[900px] bg-noche px-5 py-12 text-tinta md:py-16">
      <p className="dato text-tinta-3">
        <Link href="/" className="hover:text-tinta">LiveGuide</Link> · Diagnóstico
      </p>
      <h1 className="mt-4 text-[clamp(32px,5vw,48px)] leading-[0.95] font-extralight tracking-[-0.04em]">
        Qué pasó en este navegador
      </h1>
      <p className="mt-4 max-w-[560px] text-tinta-2">
        {eventos.length === 0
          ? "Todavía no hay nada registrado. Usá la app y volvé."
          : `${eventos.length} eventos guardados, ${fallas} ${fallas === 1 ? "falla" : "fallas"}. Lo mismo llega a los logs del servidor.`}
      </p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={descargar} disabled={eventos.length === 0} className="boton-primario h-10 px-5">
          Descargar JSON
        </button>
        <button type="button" onClick={limpiarRegistro} disabled={eventos.length === 0} className="boton h-10 px-5">
          Borrar
        </button>
      </div>

      {resumen.length > 0 && (
        <section className="mt-12" aria-labelledby="t-latencias">
          <h2 id="t-latencias" className="dato text-tinta-3">Latencias</h2>
          <table className="mt-3 w-full border-y border-linea text-left text-[15px]">
            <thead className="dato text-tinta-3">
              <tr>
                <th className="py-2.5 font-normal">Qué</th>
                <th className="py-2.5 text-right font-normal">Veces</th>
                <th className="py-2.5 text-right font-normal">Mediana</th>
                <th className="py-2.5 text-right font-normal">P95</th>
                <th className="py-2.5 text-right font-normal">Fallas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {resumen.map((r) => (
                <tr key={r.nombre}>
                  <td className="py-2.5 font-mono text-[13px]">{r.nombre}</td>
                  <td className="py-2.5 text-right text-tinta-2">{r.n}</td>
                  <td className="py-2.5 text-right">{r.n ? ms(r.p50) : "—"}</td>
                  <td className="py-2.5 text-right">{r.n ? ms(r.p95) : "—"}</td>
                  <td className={`py-2.5 text-right ${r.errores ? "font-medium text-tinta" : "text-tinta-3"}`}>{r.errores}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {recientes.length > 0 && (
        <section className="mt-12" aria-labelledby="t-eventos">
          <h2 id="t-eventos" className="dato text-tinta-3">Eventos, del más nuevo al más viejo</h2>
          <ol className="mt-3 divide-y divide-linea border-y border-linea">
            {recientes.map((e, i) => {
              const falla = e.tipo === "error" || e.tipo === "slide";
              return (
                <li key={`${e.t}-${i}`} className="grid grid-cols-[72px_1fr_auto] items-baseline gap-x-3 py-2.5 text-[14px]">
                  <span className="dato text-tinta-3">{hora(e.t)}</span>
                  <span className="min-w-0">
                    <span className={falla ? "font-medium text-tinta" : "text-tinta-2"}>{e.tipo}</span>
                    <span className="ml-2 font-mono text-[13px] text-tinta-2">{e.nombre}</span>
                    {e.estado ? <span className="ml-2 text-tinta-3">HTTP {e.estado}</span> : null}
                    {e.detalle && <span className="mt-0.5 block break-words text-tinta-2">{e.detalle}</span>}
                    {e.ruta && <span className="mt-0.5 block font-mono text-[11px] text-tinta-3">{e.ruta}</span>}
                  </span>
                  <span className="text-right text-tinta-2">{e.ms !== undefined ? ms(e.ms) : ""}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </main>
  );
}
