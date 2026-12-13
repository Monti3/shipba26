"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";

const BARRAS = 56;
const SALIDA = [0.22, 1, 0.36, 1] as const;

/**
 * Apertura de la charla: una barra de voz que sigue la onda real del micrófono y, encima, el
 * texto que se va armando. Las palabras entran desenfocadas y se acomodan solas en un titular
 * prolijo (la última frase confirmada); lo que todavía se está diciendo corre debajo de la onda.
 * Cuando el carril rápido encuentra algo que dibujar, el titular se corre y deja la escena.
 */
export function OndaVoz({
  leer,
  final,
  parcial,
  compacto,
  apagado,
}: {
  /** Analizador del micrófono (o null si todavía no hay audio). */
  leer: () => AnalyserNode | null;
  final: string;
  parcial: string;
  compacto: boolean;
  /** El carril rápido tiene una pieza en foco: el titular se retira. */
  apagado: boolean;
}) {
  const barras = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    const niveles = new Float32Array(BARRAS);
    let datos: Uint8Array<ArrayBuffer> | null = null;
    const ciclo = (t: number) => {
      raf = requestAnimationFrame(ciclo);
      const an = leer();
      if (an && (!datos || datos.length !== an.frequencyBinCount)) datos = new Uint8Array(an.frequencyBinCount);
      if (an && datos) an.getByteFrequencyData(datos);
      for (let i = 0; i < BARRAS; i++) {
        // Simétrica desde el centro: graves al medio, agudos a los costados.
        const k = Math.abs(i - (BARRAS - 1) / 2) / ((BARRAS - 1) / 2);
        let v = 0;
        if (datos) {
          const bin = Math.min(datos.length - 1, Math.floor(2 + k * k * datos.length * 0.45));
          v = datos[bin] / 255;
        }
        const reposo = 0.04 + 0.025 * Math.sin(t / 700 + i * 0.4);
        const objetivo = Math.max(reposo, v * (1 - k * 0.35));
        niveles[i] += (objetivo - niveles[i]) * (objetivo > niveles[i] ? 0.45 : 0.12);
        const el = barras.current[i];
        if (el) {
          el.style.transform = `scaleY(${Math.max(0.03, niveles[i]).toFixed(3)})`;
          el.style.opacity = (0.35 + niveles[i] * 0.65).toFixed(3);
        }
      }
    };
    raf = requestAnimationFrame(ciclo);
    return () => cancelAnimationFrame(raf);
  }, [leer]);

  // Titular: la última frase confirmada (o la cola del texto), palabra por palabra con id estable.
  const titular = useMemo(() => {
    const todas = final.split(/\s+/).filter(Boolean);
    const base = todas.length;
    const texto = final.trim();
    const corte = Math.max(texto.lastIndexOf(". ", texto.length - 2), texto.lastIndexOf("? ", texto.length - 2), texto.lastIndexOf("! ", texto.length - 2));
    const frase = (corte > 0 ? texto.slice(corte + 2) : texto).split(/\s+/).filter(Boolean);
    const cola = frase.slice(-(compacto ? 14 : 18));
    return cola.map((w, i) => ({ w, id: base - cola.length + i }));
  }, [final, compacto]);
  const palabrasParcial = parcial === "…" ? [] : parcial.split(/\s+/).filter(Boolean);
  const enCurso = palabrasParcial.slice(-(compacto ? 8 : 12));
  const desde = palabrasParcial.length - enCurso.length;
  const callado = !final.trim() && enCurso.length === 0;

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-[6%]">
      <motion.div
        animate={{ opacity: apagado ? 0 : 1, y: apagado ? -24 : 0, filter: apagado ? "blur(10px)" : "blur(0px)" }}
        transition={{ duration: 0.6, ease: SALIDA }}
        className="flex min-h-[2.3em] max-w-[1100px] flex-wrap content-end justify-center gap-x-[0.26em] text-center leading-[1.08] font-extralight tracking-[-0.035em] text-tinta"
        style={{ fontSize: compacto ? "clamp(26px,7.5vw,38px)" : "clamp(34px,3.6vw,64px)" }}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {callado ? (
            <motion.span
              key="invitacion"
              initial={{ opacity: 0, filter: "blur(10px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(10px)", y: -10 }}
              transition={{ duration: 0.7, ease: SALIDA }}
              className="text-tinta-2"
            >
              Empezá a hablar.
            </motion.span>
          ) : (
            titular.map((p) => (
              <motion.span
                key={p.id}
                layout="position"
                initial={{ opacity: 0, y: 18, filter: "blur(12px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -14, filter: "blur(8px)" }}
                transition={{ duration: 0.65, ease: SALIDA, layout: { duration: 0.5, ease: SALIDA } }}
                className="inline-block"
              >
                {p.w}
              </motion.span>
            ))
          )}
        </AnimatePresence>
      </motion.div>

      {/* La onda: monocroma, simétrica, sigue la voz real. */}
      <div className={`flex items-center justify-center gap-[3px] ${compacto ? "mt-8 h-16" : "mt-12 h-24"}`} aria-hidden>
        {Array.from({ length: BARRAS }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              barras.current[i] = el;
            }}
            className="block h-full w-[3px] origin-center rounded-full bg-tinta will-change-transform"
            style={{ transform: "scaleY(0.04)", opacity: 0.35 }}
          />
        ))}
      </div>

      {/* Lo que se está diciendo ahora, corriendo debajo de la onda. */}
      <div className="mt-6 flex h-[1.4em] max-w-[900px] flex-wrap justify-center gap-x-[0.3em] overflow-hidden text-tinta-2" style={{ fontSize: compacto ? 16 : 20 }}>
        <AnimatePresence mode="popLayout" initial={false}>
          {enCurso.map((w, i) => (
            <motion.span
              key={`${desde + i}:${w}`}
              layout="position"
              initial={{ opacity: 0, filter: "blur(6px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="inline-block"
            >
              {w}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
