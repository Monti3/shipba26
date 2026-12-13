"use client";

/**
 * Piezas del núcleo (catálogo de docs/taxonomia-charlas.md):
 * P-01 Cifra grande · P-05 Comparación · P-06 Línea de tiempo · P-07 Pasos · P-08 Globo.
 * Se registran al importar este módulo (lo importa <CarrilRapido>).
 *
 * Tamaños en unidades de contenedor (cqh/cqw): el carril ocupa el área que le
 * dé el estudio y todo escala con ella.
 */

import { motion } from "motion/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  formatear,
  presentar,
  type EscenaCifra,
  type EscenaComparacion,
  type EscenaGlobo,
  type EscenaLinea,
  type EscenaPasos,
  type ItemMagnitud,
} from "@/lib/rapido/extraer";
import { MotorGlobo } from "@/lib/rapido/globo3d";
import { Cuenta } from "./Cuenta";
import { firmaDe, textoLatencia, useDibujado, useLatencia } from "./latencia";
import { registrarPieza, type PropsPieza } from "./piezas";

const SALIDA = [0.22, 1, 0.36, 1] as const;

const LARGAS: Record<string, string> = { s: "segundos", min: "minutos", h: "horas", ms: "milisegundos", "×": "veces" };
const unidadLarga = (u: string) => LARGAS[u] ?? u;
const esPegada = (u: string) => u === "°" || u === "%" || u === "×";

export function Dato({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`dato ${className}`} style={{ fontSize: "max(11px, 1.25cqh)" }}>
      {children}
    </div>
  );
}

/** Valor + unidad en una línea, para barras, pasos y pila. */
function textoMagnitud(m: ItemMagnitud): string {
  const p = presentar(m);
  const n = formatear(p.valor, p.decimales);
  const esc = p.escala ? ` ${p.escala}` : "";
  if (m.unidadAntes) return `${m.aprox ? "~" : ""}${m.unidad} ${n}${esc}`;
  return `${m.aprox ? "~" : ""}${n}${esc}${esPegada(m.unidad) ? m.unidad : ` ${m.unidad}`}`;
}

function ValorEnLinea({ m, conteo = true }: { m: ItemMagnitud; conteo?: boolean }) {
  const p = presentar(m);
  return (
    <span className="whitespace-nowrap">
      {m.aprox && <span className="text-tinta-3">~</span>}
      {m.unidadAntes && <span className="mr-[0.15em] text-[0.55em] font-medium text-lima">{m.unidad}</span>}
      {conteo ? <Cuenta valor={p.valor} decimales={p.decimales} /> : formatear(p.valor, p.decimales)}
      {p.escala && <span className="ml-[0.2em] text-[0.45em] font-light text-tinta-2">{p.escala}</span>}
      {!m.unidadAntes &&
        (esPegada(m.unidad) ? (
          <span className="text-lima">{m.unidad}</span>
        ) : (
          <span className="ml-[0.2em] text-[0.45em] font-medium text-lima">{m.unidad}</span>
        ))}
    </span>
  );
}

// ---------------------------------------------------------------- P-01 Cifra grande

function PiezaCifra({ escena }: PropsPieza<EscenaCifra>) {
  const m = escena.magnitud;
  const ms = useDibujado(firmaDe(m));
  const rotulos = useLatencia().rotulos !== false;
  const p = presentar(m);
  const pegada = !m.unidadAntes && esPegada(m.unidad);
  const debajo = [p.escala, !m.unidadAntes && !pegada ? unidadLarga(m.unidad) : ""].filter(Boolean).join(" ");
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6cqw] text-center">
      <Dato className="mb-[2cqh] text-tinta-2">{m.etiqueta || "dato"}</Dato>
      <div
        className="flex items-start font-extralight leading-[0.86] tracking-[-0.045em] text-tinta"
        style={{ fontSize: "min(36cqh, 23cqw)" }}
      >
        {m.unidadAntes && (
          <span className="mr-[0.12em] mt-[0.12em] text-[0.24em] font-medium tracking-normal text-lima">{m.unidad}</span>
        )}
        {m.aprox && <span className="mr-[0.06em] self-center text-[0.5em] text-tinta-3">~</span>}
        <Cuenta valor={p.valor} decimales={p.decimales} />
        {pegada && <span className={m.unidad === "°" ? "text-lima" : "ml-[0.04em] text-[0.55em] text-lima"}>{m.unidad}</span>}
      </div>
      {debajo && (
        <div className="mt-[2.2cqh] font-medium tracking-[-0.01em] text-lima" style={{ fontSize: "min(5.2cqh, 3.6cqw)" }}>
          {debajo}
        </div>
      )}
      {m.corrigeA !== null && (
        <Dato className="mt-[1.6cqh] text-tinta-3">
          corrigió <span className="line-through">{formatear(m.corrigeA, 0)}</span>
        </Dato>
      )}
      {rotulos && <Dato className="mt-[3cqh] text-tinta-3">{textoLatencia(ms)}</Dato>}
    </div>
  );
}

// ---------------------------------------------------------------- P-05 Comparación

function Barra({ m, alto, ultima, maxCifras }: { m: ItemMagnitud; alto: number; ultima: boolean; maxCifras: number }) {
  const ms = useDibujado(firmaDe(m));
  const rotulos = useLatencia().rotulos !== false;
  return (
    <div className="flex h-full flex-col items-center justify-end" style={{ width: `min(${maxCifras > 4 ? 15 : 12}cqw, 200px)` }}>
      <div
        className={`mb-[1.6cqh] font-extralight leading-none tracking-[-0.03em] ${ultima ? "text-tinta" : "text-tinta-2"}`}
        style={{ fontSize: "min(8.5cqh, 5cqw)" }}
      >
        <ValorEnLinea m={m} />
      </div>
      <div className="relative w-full flex-1">
        <motion.div
          className={`absolute inset-x-0 bottom-0 rounded-t-[6px] ${ultima ? "bg-lima" : "border border-white/20 bg-white/[0.07]"}`}
          initial={{ height: "3%" }}
          animate={{ height: `${Math.max(3, alto * 100)}%` }}
          transition={{ duration: 0.7, ease: SALIDA }}
        />
      </div>
      <Dato className={`mt-[1.4cqh] h-[3.4em] w-full text-center ${ultima ? "text-tinta" : "text-tinta-3"}`}>
        <div className="line-clamp-2">{m.etiqueta || "—"}</div>
        {ultima && rotulos && <div className="mt-1 text-tinta-3">{ms === undefined ? "…" : `${Math.round(ms)} ms`}</div>}
      </Dato>
    </div>
  );
}

function PiezaComparacion({ escena }: PropsPieza<EscenaComparacion>) {
  const mags = escena.magnitudes;
  const max = Math.max(...mags.map((m) => m.valor * m.factor), 1e-9);
  const ult = mags[mags.length - 1];
  const ant = mags[mags.length - 2];
  const delta = ult.valor * ult.factor - ant.valor * ant.factor;
  const pct = ant.valor ? (delta / (ant.valor * ant.factor)) * 100 : 0;
  const deltaTxt =
    ult.unidad === "%"
      ? `${delta >= 0 ? "+" : "−"}${formatear(Math.abs(delta), 0)} puntos`
      : `${pct >= 0 ? "+" : "−"}${formatear(Math.abs(pct), Math.abs(pct) < 10 ? 1 : 0)} % vs. anterior`;
  const maxCifras = Math.max(...mags.map((m) => textoMagnitud(m).length));
  return (
    <div className="absolute inset-0 flex flex-col px-[8cqw] pb-[13cqh] pt-[9cqh]">
      <div className="flex items-baseline gap-[2cqw]">
        <Dato className="text-tinta-2">comparación · {mags.length} valores</Dato>
        <Dato className="text-lima">{deltaTxt}</Dato>
      </div>
      <div className="mt-[4cqh] flex min-h-0 flex-1 items-end justify-center gap-[5cqw] border-b border-white/15">
        {mags.map((m, i) => (
          <Barra key={m.id} m={m} alto={(m.valor * m.factor) / max} ultima={i === mags.length - 1} maxCifras={maxCifras} />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- P-06 Línea de tiempo

function Hito({ anio, etiqueta, x, ultimo, firma }: { anio: number; etiqueta: string; x: number; ultimo: boolean; firma: string }) {
  const ms = useDibujado(firma);
  const rotulos = useLatencia().rotulos !== false;
  return (
    <motion.div
      className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
      style={{ left: `${x}%` }}
      initial={{ opacity: 0, y: -18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: SALIDA }}
    >
      <div
        className={`absolute bottom-[calc(100%+2.4cqh)] font-extralight leading-none tracking-[-0.03em] ${ultimo ? "text-tinta" : "text-tinta-2"}`}
        style={{ fontSize: ultimo ? "min(13cqh, 8cqw)" : "min(8cqh, 5cqw)" }}
      >
        {anio}
      </div>
      <div className="relative -translate-y-1/2">
        <div className={`size-[14px] rounded-full ${ultimo ? "bg-lima" : "border border-lima bg-noche"}`} />
        {ultimo && (
          <motion.div
            className="absolute inset-0 rounded-full border border-lima"
            animate={{ scale: [1, 3.2], opacity: [0.8, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
          />
        )}
      </div>
      <Dato className={`mt-[1.4cqh] max-w-[18ch] text-center ${ultimo ? "text-tinta" : "text-tinta-3"}`}>
        {etiqueta || "—"}
      </Dato>
      {ultimo && rotulos && <Dato className="mt-[0.8cqh] text-tinta-3">{ms === undefined ? "…" : `${Math.round(ms)} ms`}</Dato>}
    </motion.div>
  );
}

function PiezaLinea({ escena }: PropsPieza<EscenaLinea>) {
  const anios = escena.anios;
  const valores = anios.map((a) => a.anio);
  let min = Math.min(...valores);
  let max = Math.max(...valores);
  const margen = Math.max(1, Math.round((max - min) * 0.12));
  min -= margen;
  max += margen;
  const x = (a: number) => ((a - min) / (max - min)) * 100;
  const rango = max - min;
  const paso = rango <= 12 ? 1 : rango <= 40 ? 5 : rango <= 120 ? 10 : 50;
  const marcas: number[] = [];
  for (let a = Math.ceil(min / paso) * paso; a <= max; a += paso) marcas.push(a);
  const ult = anios[anios.length - 1];
  return (
    <div className="absolute inset-0">
      <Dato className="absolute left-[8cqw] top-[9cqh] text-tinta-2">línea de tiempo · {anios.length} hitos</Dato>
      <div className="absolute inset-x-[8cqw] top-[56%]">
        <div className="h-px w-full bg-white/15" />
        <motion.div
          className="absolute left-0 top-0 h-px bg-lima"
          initial={{ width: 0 }}
          animate={{ width: `${x(ult.anio)}%` }}
          transition={{ duration: 0.6, ease: SALIDA }}
        />
        {marcas.map((a) => (
          <div key={a} className="absolute top-0 -translate-x-1/2" style={{ left: `${x(a)}%` }}>
            <div className="mx-auto h-[1.2cqh] w-px bg-white/20" />
            {!valores.includes(a) && (
              <div className="dato mt-[9cqh] text-tinta-3/60" style={{ fontSize: "max(10px, 1.05cqh)" }}>
                {a}
              </div>
            )}
          </div>
        ))}
        {anios.map((a, i) => (
          <Hito
            key={a.id}
            anio={a.anio}
            etiqueta={a.etiqueta}
            x={x(a.anio)}
            ultimo={i === anios.length - 1}
            firma={firmaDe(a)}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- P-07 Pasos

function FilaPaso({ n, texto, mags, actual, firma }: { n: number; texto: string; mags: ItemMagnitud[]; actual: boolean; firma: string }) {
  const ms = useDibujado(firma);
  const rotulos = useLatencia().rotulos !== false;
  return (
    <motion.div
      className="relative flex items-baseline gap-[2.6cqw]"
      initial={{ opacity: 0, x: -28 }}
      animate={{ opacity: actual ? 1 : 0.4, x: 0 }}
      transition={{ duration: 0.3, ease: SALIDA }}
    >
      <span
        className={`dato relative z-10 flex size-[4.4cqh] shrink-0 translate-y-[-0.2em] items-center justify-center self-center rounded-full ${actual ? "bg-lima text-noche" : "border border-lima/60 bg-noche text-lima"}`}
        style={{ fontSize: "max(11px, 1.35cqh)" }}
      >
        {String(n).padStart(2, "0")}
      </span>
      <span className="font-extralight leading-tight tracking-[-0.02em] text-tinta" style={{ fontSize: "min(6.4cqh, 4cqw)" }}>
        {texto || "…"}
      </span>
      {mags.map((m) => (
        <span key={m.id} className="font-light tracking-[-0.02em] text-lima" style={{ fontSize: "min(6.4cqh, 4cqw)" }}>
          <ValorEnLinea m={m} />
        </span>
      ))}
      {actual && rotulos && <Dato className="ml-auto self-center pl-[2cqw] text-tinta-3">{ms === undefined ? "…" : `${Math.round(ms)} ms`}</Dato>}
    </motion.div>
  );
}

function PiezaPasos({ escena }: PropsPieza<EscenaPasos>) {
  const visibles = escena.pasos.slice(-5);
  const desde = escena.pasos.length - visibles.length;
  return (
    <div className="absolute inset-0 flex flex-col justify-center px-[9cqw]">
      <Dato className="mb-[4cqh] text-tinta-2">paso a paso · {escena.pasos.length}</Dato>
      <div className="relative flex flex-col gap-[3.4cqh]">
        <div className="absolute bottom-[2.2cqh] left-[2.2cqh] top-[2.2cqh] w-px bg-lima/30" />
        {visibles.map((p, i) => (
          <FilaPaso
            key={p.id}
            n={desde + i + 1}
            texto={p.texto}
            mags={p.magnitudes}
            actual={i === visibles.length - 1}
            firma={p.id}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- P-08 Globo

function PiezaGlobo({ escena, enFoco }: PropsPieza<EscenaGlobo>) {
  const ref = useRef<HTMLDivElement>(null);
  const motor = useRef<MotorGlobo | null>(null);
  const lat = useLatencia();
  useLayoutEffect(() => {
    if (!ref.current) return;
    let m: MotorGlobo | null = null;
    try {
      m = new MotorGlobo(ref.current, { onDibujado: (firma, ms) => lat.reportar(firma, ms) });
    } catch (e) {
      console.warn("[carril rápido] sin WebGL para el globo", e);
    }
    motor.current = m;
    return () => {
      m?.destruir();
      motor.current = null;
    };
  }, [lat]);
  useLayoutEffect(() => {
    motor.current?.setPuntos(
      escena.lugares.map((l) => ({
        id: l.id,
        nombre: l.lugar.nombre,
        lat: l.lugar.lat,
        lon: l.lugar.lon,
        llego: lat.llegada(firmaDe(l)),
      })),
    );
  }, [escena, lat]);
  const n = escena.lugares.length;
  return (
    <div className="absolute inset-0">
      <div ref={ref} className="absolute inset-0" />
      {enFoco && n > 0 && (
        <Dato className="absolute left-[6cqw] top-[7cqh] text-tinta-2">
          recorrido · {n} {n === 1 ? "lugar" : "lugares"}
        </Dato>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- registro

registrarPieza<EscenaGlobo>({
  tipo: "globo",
  nombre: "Globo",
  Componente: PiezaGlobo,
  resumen: (e) => e.lugares.map((l) => l.lugar.nombre).join(" → "),
  persistente: { vacia: { tipo: "globo", id: "globo-vacio", fin: -1, lugares: [] } },
});
registrarPieza<EscenaCifra>({
  tipo: "cifra",
  nombre: "Cifra grande",
  Componente: PiezaCifra,
  resumen: (e) => `${textoMagnitud(e.magnitud)}${e.magnitud.etiqueta ? ` · ${e.magnitud.etiqueta}` : ""}`,
});
registrarPieza<EscenaComparacion>({
  tipo: "comparacion",
  nombre: "Comparación",
  Componente: PiezaComparacion,
  resumen: (e) => e.magnitudes.map(textoMagnitud).join(" vs. "),
});
registrarPieza<EscenaLinea>({
  tipo: "linea",
  nombre: "Línea de tiempo",
  Componente: PiezaLinea,
  resumen: (e) => e.anios.map((a) => a.anio).join(" → "),
});
registrarPieza<EscenaPasos>({
  tipo: "pasos",
  nombre: "Pasos",
  Componente: PiezaPasos,
  resumen: (e) => `${e.pasos.length} pasos · ${e.pasos[0]?.texto ?? ""}`,
});

export { textoMagnitud };
