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
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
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

export function CarrilRapido({ final, parcial, marca, className = "h-full w-full", insignia = true, alMedir, rotulos = true }: CarrilRapidoProps) {
  const ext: Extraccion = useMemo(() => {
    const v = ventana(final, parcial);
    return extraer(v.texto, { desdeParcial: v.desdeParcial, prefijo: v.prefijo });
  }, [final, parcial]);

  // Cero de la latencia: cuándo llegó este texto. Lo escribe <Marcar> (primer hijo del árbol),
  // cuyo efecto de layout corre antes que los de las piezas que lo leen.
  const marcaRef = useRef(0);

  const llegadas = useRef(new Map<string, number>());
  const medidas = useRef(new Map<string, number>());
  const [ultimas, setUltimas] = useState<number[]>([]);

  // Las medidas llegan en un rAF, después del commit: la ref ya tiene el alMedir vigente.
  const alMedirRef = useRef(alMedir);
  useLayoutEffect(() => {
    alMedirRef.current = alMedir;
  }, [alMedir]);
  const reportar = useCallback((firma: string, ms: number) => {
    if (medidas.current.has(firma)) return;
    medidas.current.set(firma, ms);
    setUltimas((u) => [...u.slice(-19), ms]);
    alMedirRef.current?.(ms);
  }, []);
  const anotarLlegada = useCallback((t: number) => {
    marcaRef.current = t;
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
  const defFoco = foco ? obtenerPieza(foco.tipo) : undefined;
  const persistentes = piezasRegistradas().filter((p) => p.persistente);
  const anteriores = ext.escenas.filter((e) => e !== foco).slice(-3).reverse();

  return (
    <LatenciaCtx.Provider value={lat}>
      <Marcar alLlegar={anotarLlegada} marca={marca} final={final} parcial={parcial} />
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
              style={{ opacity: activa ? 1 : 0, transition: `opacity ${activa ? 160 : 320}ms ease` }}
            >
              <def.Componente escena={ultima} enFoco={activa} />
            </div>
          );
        })}

        <AnimatePresence initial={false}>
          {foco && defFoco && !defFoco.persistente && (
            <motion.div
              key={`${foco.tipo}:${foco.id}`}
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 0.97, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 1.02, filter: "blur(8px)" }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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

/**
 * Anota cuándo llegó el texto (la `marca` de afuera o el commit que lo trae). Va primero dentro
 * del proveedor: su efecto de layout corre antes que los de las piezas, que leen la marca al
 * medir «palabra → dibujo». Así el render queda puro y la medición no cambia.
 */
function Marcar({ alLlegar, marca, final, parcial }: { alLlegar: (t: number) => void; marca?: number; final: string; parcial: string }) {
  useLayoutEffect(() => {
    alLlegar(marca ?? performance.now());
  }, [alLlegar, marca, final, parcial]);
  return null;
}
