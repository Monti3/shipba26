"use client";

/**
 * <CarrilRapido> · visuales en < 1 s desde la palabra, sin LLM, en el navegador.
 *
 * Capa transparente pensada para ir ENCIMA del tablero: ocupa el 100 % del
 * contenedor que le des (posicionalo vos) y escala con él. Muestra solo la
 * pieza de lo último dicho; las anteriores quedan como una pila de una línea.
 *
 * Uso mínimo en el estudio:
 *
 *   <div className="absolute inset-0 pointer-events-none">
 *     <CarrilRapido final={textoConfirmado} parcial={parcialEnCurso} marca={tLlegada} />
 *   </div>
 *
 * Props:
 *  - final    Texto confirmado de la charla (crece). Puede ser la charla entera:
 *             internamente procesa solo la cola en ventanas estables.
 *  - parcial  Parcial en curso del reconocedor (Scribe / Web Speech); se
 *             reescribe todo el tiempo. Puede ser "".
 *  - marca    Opcional. performance.now() del momento en que llegó ese texto
 *             (p. ej. en el onmessage del WebSocket de Scribe). Si no se pasa,
 *             se toma al recibir las props. Es el cero de la latencia medida.
 *  - className Opcional. Por defecto "h-full w-full".
 *  - insignia Opcional (true). Muestra la latencia «palabra → dibujo» arriba a la derecha.
 *  - rotulos  Opcional (true). Rótulos técnicos: «N ms desde la palabra» en cada pieza y la
 *             pila de tipos («CIFRA GRANDE …»). Apagalos en el escenario.
 *  - alMedir  Opcional. Recibe cada latencia «palabra → dibujo» medida (ms), para
 *             mostrarla afuera (el estudio la pone en la esquina de los carriles).
 *
 * Piezas: Globo, Cifra grande, Comparación, Línea de tiempo, Pasos (ver
 * piezas-nucleo.tsx) + Variación, Serie, Proporción, Monto, Mercado, Embudo,
 * Medidor, Equivalencia, Lista, Ranking y Versus (piezas-extra.tsx, detectores
 * en src/lib/rapido/detectores.ts). Para sumar otras: registrarDetector() + registrarPieza().
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useInsertionEffect, useCallback, useMemo, useRef, useState } from "react";
import { extraer, type EscenaBase, type Extraccion } from "@/lib/rapido/extraer";
import { LatenciaCtx, type Latencia } from "./latencia";
import { Dato } from "./piezas-nucleo";
import { obtenerPieza, piezasRegistradas } from "./piezas";
import "./piezas-extra";

export type CarrilRapidoProps = {
  final: string;
  parcial: string;
  marca?: number;
  className?: string;
  insignia?: boolean;
  alMedir?: (ms: number) => void;
  rotulos?: boolean;
  /** Avisa qué tipo de pieza está en foco (null si ninguna): el estudio corre la onda de voz. */
  alFoco?: (tipo: string | null) => void;
};

/** Charlas largas: procesa la cola en bloques de 800 palabras (ids estables dentro del bloque). */
function ventana(final: string, parcial: string): { texto: string; desdeParcial: number; prefijo: string } {
  const palabras = final.split(/\s+/).filter(Boolean);
  let base = final;
  let prefijo = "";
  if (palabras.length > 1200) {
    const inicio = Math.floor((palabras.length - 400) / 800) * 800;
    base = palabras.slice(inicio).join(" ");
    prefijo = `v${inicio}-`;
  }
  const sep = base && parcial ? " " : "";
  return { texto: base + sep + parcial, desdeParcial: base.length + sep.length, prefijo };
}

export function CarrilRapido({ final, parcial, marca, className = "h-full w-full", insignia = true, alMedir, rotulos = true, alFoco }: CarrilRapidoProps) {
  const ext: Extraccion = useMemo(() => {
    const v = ventana(final, parcial);
    return extraer(v.texto, { desdeParcial: v.desdeParcial, prefijo: v.prefijo });
  }, [final, parcial]);

  // Cero de la latencia: cuándo llegó este texto.
  const marcaRef = useRef(0);
  // Fijar la marca antes de los layout effects de las piezas, fuera del render.
  useInsertionEffect(()=>{marcaRef.current=marca??performance.now()},[marca,final,parcial]);

  const llegadas = useRef(new Map<string, number>());
  const medidas = useRef(new Map<string, number>());
  const [ultimas, setUltimas] = useState<number[]>([]);

  const alMedirRef = useRef(alMedir);
  useInsertionEffect(()=>{alMedirRef.current = alMedir},[alMedir]);
  const reportar = useCallback((firma: string, ms: number) => {
    if (medidas.current.has(firma)) return;
    medidas.current.set(firma, ms);
    setUltimas((u) => [...u.slice(-19), ms]);
    alMedirRef.current?.(ms);
  }, []);
  const lat: Latencia = useMemo(
    () => ({
      llegada: (firma) => {
        let t = llegadas.current.get(firma);
        if (t === undefined) {
          t = marcaRef.current;
          llegadas.current.set(firma, t);
        }
        return t;
      },
      reportar,
      ms: (firma) => medidas.current.get(firma),
      rotulos,
    }),
    [reportar, rotulos],
  );

  const foco = ext.foco;
  const tipoFoco = foco?.tipo ?? null;
  useEffect(() => {
    alFoco?.(tipoFoco);
  }, [tipoFoco, alFoco]);
  const defFoco = foco ? obtenerPieza(foco.tipo) : undefined;
  const persistentes = piezasRegistradas().filter((p) => p.persistente);
  const anteriores = ext.escenas.filter((e) => e !== foco).slice(-3).reverse();

  return (
    <LatenciaCtx.Provider value={lat}>
      <div
        className={`pointer-events-none relative isolate overflow-hidden ${className}`}
        style={{ containerType: "size" }}
        aria-live="polite"
        data-carril-foco={foco?.tipo ?? ""}
      >
        {persistentes.map((def) => {
          const ultima = [...ext.escenas].reverse().find((e) => e.tipo === def.tipo) ?? def.persistente!.vacia;
          const activa = foco?.tipo === def.tipo;
          return (
            <div
              key={def.tipo}
              className="absolute inset-0"
              style={{
                opacity: activa ? 1 : 0,
                filter: activa ? "blur(0px)" : "blur(10px)",
                transform: activa ? "scale(1)" : "scale(0.96)",
                transition: "opacity 520ms cubic-bezier(.22,1,.36,1), filter 520ms cubic-bezier(.22,1,.36,1), transform 620ms cubic-bezier(.22,1,.36,1)",
              }}
            >
              <def.Componente escena={ultima} enFoco={activa} />
            </div>
          );
        })}

        <AnimatePresence initial={false}>
          {foco && defFoco && !defFoco.persistente && (
            <motion.div
              // Por tipo, no por id: la misma pieza se actualiza en su lugar (los números cuentan
              // desde el valor anterior, las barras crecen) en vez de desmontarse y parpadear.
              key={foco.tipo}
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 0.94, y: 18, filter: "blur(14px)" }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 1.04, y: -14, filter: "blur(14px)" }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <defFoco.Componente escena={foco} enFoco />
            </motion.div>
          )}
        </AnimatePresence>

        {rotulos && <Pila escenas={anteriores} />}
        {insignia && <Insignia ultimas={ultimas} />}
      </div>
    </LatenciaCtx.Provider>
  );
}

function Pila({ escenas }: { escenas: EscenaBase[] }) {
  return (
    <div className="absolute bottom-[4cqh] left-[4cqw] flex max-w-[60cqw] flex-col-reverse gap-[0.9cqh]">
      <AnimatePresence initial={false}>
        {escenas.map((e, i) => {
          const def = obtenerPieza(e.tipo);
          if (!def) return null;
          return (
            <motion.div
              key={`${e.tipo}:${e.id}`}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: [0.8, 0.5, 0.3][i] ?? 0.25, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="flex items-baseline gap-3 truncate"
            >
              <Dato className="shrink-0 text-lima/80">{def.nombre}</Dato>
              <Dato className="truncate normal-case text-tinta-2">{def.resumen(e)}</Dato>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function Insignia({ ultimas }: { ultimas: number[] }) {
  const ult = ultimas[ultimas.length - 1];
  const orden = [...ultimas].sort((a, b) => a - b);
  const mediana = orden.length ? orden[Math.floor(orden.length / 2)] : undefined;
  return (
    <div className="absolute right-[3cqw] top-[3.5cqh] text-right">
      <Dato className="text-tinta-3">palabra → dibujo</Dato>
      <div className="mt-1 font-mono tabular-nums text-lima" style={{ fontSize: "max(14px, 2.2cqh)" }}>
        {ult === undefined ? "— ms" : `${Math.round(ult)} ms`}
      </div>
      <Dato className="mt-1 text-tinta-3">
        {mediana === undefined ? "sin IA · en el navegador" : `mediana ${Math.round(mediana)} ms · sin IA`}
      </Dato>
    </div>
  );
}

export default CarrilRapido;
