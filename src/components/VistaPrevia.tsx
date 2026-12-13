"use client";

import { memo, useContext, useEffect, useRef, useState } from "react";
import type { Brief } from "@/lib/brief";
import { documentoSlide } from "@/lib/documento";
import { SLIDE_W, type EstadoRica } from "@/lib/lienzo";
import { metricas } from "@/lib/metricas";
import { dibujaAlgo, prefijoEjecutable } from "@/lib/progresivo";
import { PoliticaVisual } from "./estudio/politicaVisual";

const ESCALA = SLIDE_W / 1280;
/** Tiempo mínimo entre dos vistas previas (cada una recarga el iframe). */
const INTERVALO_MS = 700;
/** Si una vista previa no avisa en este tiempo, se deja de esperarla. */
const ESPERA_CARGA_MS = 2500;

type Capa = { n: number; doc: string; lista: boolean };

/**
 * Dibujo progresivo de la slide interactiva: mientras llega el código, ejecuta lo que
 * ya está completo en un iframe aislado (mismo sandbox y CSP que la slide final) y lo
 * muestra sobre la slide base. Cada vista nueva carga oculta y reemplaza a la anterior
 * recién cuando avisa «listo»: nunca se ve un cuadro en blanco ni una vista rota.
 *
 * Montar con key `${id}:${version}` para que cada intento arranque de cero.
 */
export const VistaPrevia = memo(function VistaPrevia({
  id,
  version,
  estado,
  parcial,
  paleta,
  titulo,
  alCambiar,
  escala = ESCALA,
}: {
  id: string;
  version: number;
  estado: EstadoRica;
  parcial: string | null;
  paleta: Brief["paleta"];
  titulo: string;
  /** Avisa si hay una vista previa en pantalla. */
  alCambiar?: (visible: boolean) => void;
  /** Escala de cada vista. El estudio usa la del nodo del tablero; el público ya escala el escenario entero (1). */
  escala?: number;
}) {
  const [capas, setCapas] = useState<Capa[]>([]);
  const { v2 } = useContext(PoliticaVisual);
  const r = useRef({ n: 0, sentencias: 0, largo: 0, lanzada: 0, cargando: false });
  const prefijoToken = `${id}:previa:${version}.`;

  // Llega más código: si ya hay una sentencia nueva completa, se lanza otra vista.
  useEffect(() => {
    if (!parcial || estado !== "generando") return;
    const e = r.current;
    const ahora = performance.now();
    if (ahora - e.lanzada < INTERVALO_MS) return;
    if (e.cargando && ahora - e.lanzada < ESPERA_CARGA_MS) return;
    const p = prefijoEjecutable(parcial);
    // Un título suelto taparía el boceto: se espera a que haya dibujo.
    if (!p || !dibujaAlgo(p.html)) return;
    const crecio =
      p.sentencias > e.sentencias || (p.sentencias === e.sentencias && p.html.length - e.largo >= 240);
    if (!crecio) return;
    e.n++;
    e.sentencias = p.sentencias;
    e.largo = p.html.length;
    e.lanzada = ahora;
    e.cargando = true;
    const capa: Capa = { n: e.n, doc: documentoSlide(p.html, paleta, `${prefijoToken}${e.n}`, true, { kitPublico: v2 }), lista: false };
    setCapas((c) => [...c.filter((x) => x.lista).slice(-1), capa]);
  }, [parcial, estado, paleta, prefijoToken, v2]);

  // Cada iframe avisa «listo» o «error» con su token.
  useEffect(() => {
    const alMensaje = (ev: MessageEvent) => {
      const d = ev.data as { lg?: boolean; token?: string; tipo?: string };
      if (!d?.lg || typeof d.token !== "string" || !d.token.startsWith(prefijoToken)) return;
      const n = Number(d.token.slice(prefijoToken.length));
      if (n === r.current.n) r.current.cargando = false;
      if (d.tipo === "listo") {
        metricas.dibujo(id);
        setCapas((c) => c.filter((x) => x.n >= n).map((x) => (x.n === n ? { ...x, lista: true } : x)));
      } else if (d.tipo === "error") {
        // Una vista que falló antes de mostrarse se descarta; la que ya se ve, queda.
        setCapas((c) => c.filter((x) => x.n !== n || x.lista));
      }
    };
    window.addEventListener("message", alMensaje);
    return () => window.removeEventListener("message", alMensaje);
  }, [id, prefijoToken]);

  // La slide final ya se ve: la vista previa se retira cuando termina el fundido.
  useEffect(() => {
    if (estado !== "lista") return;
    const t = setTimeout(() => setCapas([]), 900);
    return () => clearTimeout(t);
  }, [estado]);

  const visible = capas.some((c) => c.lista);
  useEffect(() => alCambiar?.(visible), [alCambiar, visible]);

  return (
    <>
      {capas.map((c) => (
        <iframe
          key={c.n}
          title={`${titulo} (dibujándose)`}
          srcDoc={c.doc}
          sandbox="allow-scripts"
          className="pointer-events-none absolute left-0 top-0 border-0"
          style={{
            width: 1280,
            height: 720,
            transform: `scale(${escala})`,
            transformOrigin: "top left",
            opacity: c.lista ? 1 : 0,
          }}
        />
      ))}
    </>
  );
});
