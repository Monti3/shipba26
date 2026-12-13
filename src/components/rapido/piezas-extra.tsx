"use client";

/**
 * Piezas del catálogo que se suman al núcleo (docs/taxonomia-charlas.md §5):
 * P-02 Monto · P-03 Proporción · P-04 Variación · P-09 Versus · P-10 Medidor ·
 * P-11 Equivalencia · P-12 Serie · P-13 Ranking · P-14 Lista de cantidades ·
 * P-15 Embudo · P-16 Mercado. Los detectores están en src/lib/rapido/detectores.ts.
 *
 * Estética del núcleo: fondo transparente sobre el tablero, Geologica 200 para
 * números, Martian Mono chica para datos, lima protagonista; menta y cian solo
 * para distinguir partes. Sin degradados ni «universo». Un borrador (dato del
 * parcial) se ve atenuado hasta que el final lo confirma.
 */

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { formatear, presentar, type ItemMagnitud } from "@/lib/rapido/extraer";
import type {
  EscenaEmbudo,
  EscenaEquivalencia,
  EscenaLista,
  EscenaMedidor,
  EscenaMercado,
  EscenaMonto,
  EscenaProporcion,
  EscenaRanking,
  EscenaSerie,
  EscenaVariacion,
  EscenaVersus,
  Icono,
  Tono,
} from "@/lib/rapido/detectores";
import "@/lib/rapido/detectores";
import { Cuenta } from "./Cuenta";
import { firmaDe, useDibujado } from "./latencia";
import { Dato, textoMagnitud } from "./piezas-nucleo";
import { registrarPieza, type PropsPieza } from "./piezas";

const SALIDA = [0.22, 1, 0.36, 1] as const;
const LIMA = "#d4ff3a";
const MENTA = "#2effb0";
const CIAN = "#00b2ff";
const VIVO = "#ff4d6d";
const COLOR_TONO: Record<Tono, string> = { mejora: LIMA, empeora: VIVO, neutro: CIAN };
const PARTES = [LIMA, MENTA, CIAN, "#7d8796", "#3a4250"];

const LARGAS: Record<string, string> = { h: "horas" };
const esPegada = (u: string) => u === "°" || u === "%" || u === "×";

/** Marco común: título en mono, latencia y estado borrador → confirmado. */
function Marco({
  titulo,
  extra,
  ms,
  provisional,
  children,
  className = "",
}: {
  titulo: string;
  extra?: ReactNode;
  ms: number | undefined;
  provisional: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={`absolute inset-0 flex flex-col px-[8cqw] pb-[12cqh] pt-[9cqh] ${className}`}
      animate={{ opacity: provisional ? 0.55 : 1 }}
      transition={{ duration: 0.25 }}
    >
      <div className="flex items-baseline gap-[2cqw]">
        <Dato className="text-tinta-2">{titulo}</Dato>
        {extra}
        <Dato className="ml-auto pr-[12cqw] text-tinta-3">
          {provisional ? "borrador · " : ""}
          {ms === undefined ? "…" : `${Math.round(ms)} ms`}
        </Dato>
      </div>
      {children}
    </motion.div>
  );
}

/** Valor grande con unidad (moneda a la izquierda, % y ° pegados). */
function Valor({ m, tam, desde, color = "text-tinta", conteo = true }: { m: ItemMagnitud; tam: string; desde?: number; color?: string; conteo?: boolean }) {
  const p = presentar(m);
  const pegada = !m.unidadAntes && esPegada(m.unidad);
  // «a menos de cincuenta» → «< 50»; «más de» → «> »; el resto de lo aproximado, «~».
  const signo = /^menos de/i.test(m.etiqueta) ? "<" : /^m[aá]s de/i.test(m.etiqueta) ? ">" : "~";
  return (
    <span className={`inline-flex items-baseline whitespace-nowrap font-extralight leading-[0.9] tracking-[-0.04em] ${color}`} style={{ fontSize: tam }}>
      {m.aprox && <span className="mr-[0.08em] text-[0.5em] text-tinta-3">{signo}</span>}
      {m.unidadAntes && <span className="mr-[0.14em] self-start pt-[0.1em] text-[0.32em] font-medium tracking-normal text-lima">{m.unidad}</span>}
      {conteo ? <Cuenta valor={p.valor} decimales={p.decimales} desde={desde} /> : formatear(p.valor, p.decimales)}
      {pegada && <span className={m.unidad === "%" ? "ml-[0.03em] text-[0.55em] text-lima" : "text-lima"}>{m.unidad}</span>}
      {p.escala && <span className="ml-[0.18em] text-[0.36em] font-light tracking-[-0.01em] text-tinta-2">{p.escala}</span>}
      {!m.unidadAntes && !pegada && m.unidad && (
        <span className="ml-[0.18em] text-[0.24em] font-medium tracking-[-0.01em] text-lima">{m.unidad.length > 3 ? m.unidad : (LARGAS[m.unidad] ?? m.unidad)}</span>
      )}
    </span>
  );
}

function pct(v: number, dec = 0): string {
  return `${formatear(v, dec)} %`;
}

// ---------------------------------------------------------------- P-04 Variación

function PiezaVariacion({ escena: e }: PropsPieza<EscenaVariacion>) {
  const firma = e.modo === "valores" ? `${e.id}:${e.hasta ? firmaDe(e.hasta) : ""}` : e.modo === "delta" ? firmaDe(e.delta!) : `${e.id}:${e.factor}`;
  const ms = useDibujado(firma);
  const color = COLOR_TONO[e.tono];
  const titulo = ["variación", e.sujeto].filter(Boolean).join(" · ");

  if (e.modo === "valores" && e.desde && e.hasta) {
    const a = e.desde.valor * e.desde.factor;
    const b = e.hasta.valor * e.hasta.factor;
    const factor = b / a;
    const cambio = Math.abs(factor) >= 2 || factor <= 0.5 ? (factor >= 1 ? `×${formatear(factor, factor % 1 && factor < 10 ? 1 : 0)}` : `÷${formatear(1 / factor, (1 / factor) % 1 && 1 / factor < 10 ? 1 : 0)}`) : null;
    const delta = ((b - a) / a) * 100;
    const pDesde = presentar(e.desde);
    const pHasta = presentar(e.hasta);
    const mismaEscala = pDesde.escala === pHasta.escala;
    return (
      <Marco titulo={titulo} ms={ms} provisional={e.provisional}>
        <div className="flex min-h-0 flex-1 items-center justify-center gap-[4cqw]">
          <div className="relative">
            <Valor m={e.desde} tam="min(15cqh, 10cqw)" color="text-tinta-3" conteo={false} />
            <motion.div
              className="absolute left-[-4%] right-[-4%] top-[52%] h-[0.5cqh] origin-left rounded-full"
              style={{ background: color }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.35, delay: 0.1, ease: SALIDA }}
            />
            <Dato className="mt-[2cqh] text-tinta-3">antes</Dato>
          </div>
          <svg viewBox="0 0 120 24" className="w-[12cqw] shrink-0" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round">
            <motion.path d="M2 12h112M104 4l10 8-10 8" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.2, ease: SALIDA }} />
          </svg>
          <div>
            <Valor m={e.hasta} tam="min(30cqh, 19cqw)" desde={mismaEscala ? pDesde.valor : undefined} />
            <Dato className="mt-[2cqh] text-tinta-2">{e.periodo ? `después · ${e.periodo}` : "después"}</Dato>
          </div>
        </div>
        <motion.div
          className="flex items-center justify-center gap-[1.5cqw]"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45, duration: 0.3 }}
        >
          <span className="rounded-full border px-[1.4cqw] py-[0.6cqh] font-mono tabular-nums" style={{ borderColor: color, color, fontSize: "max(12px, 2cqh)" }}>
            {e.sube ? "↑" : "↓"} {delta >= 0 ? "+" : "−"}
            {formatear(Math.abs(delta), Math.abs(delta) < 10 ? 1 : 0)} %
          </span>
          {cambio && (
            <span className="font-mono tabular-nums text-tinta-2" style={{ fontSize: "max(12px, 2cqh)" }}>
              {cambio}
            </span>
          )}
        </motion.div>
      </Marco>
    );
  }

  if (e.modo === "delta" && e.delta) {
    const m = e.delta;
    return (
      <Marco titulo={titulo} ms={ms} provisional={e.provisional}>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
          <div className="flex items-center gap-[2cqw]">
            <motion.svg
              viewBox="0 0 24 24"
              className="h-[16cqh] w-[16cqh]"
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ y: e.sube ? 30 : -30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.4, ease: SALIDA }}
            >
              {e.sube ? <path d="M12 20V4M5 11l7-7 7 7" /> : <path d="M12 4v16M5 13l7 7 7-7" />}
            </motion.svg>
            <span className="font-extralight leading-none" style={{ color, fontSize: "min(30cqh, 19cqw)" }}>
              {e.sube ? "+" : "−"}
            </span>
            <Valor m={m} tam="min(30cqh, 19cqw)" />
          </div>
          {e.periodo && (
            <div className="mt-[3cqh] font-medium text-lima" style={{ fontSize: "min(5cqh, 3.4cqw)" }}>
              {e.periodo}
            </div>
          )}
        </div>
      </Marco>
    );
  }

  // factor
  const k = e.factor ?? 1;
  const mayor = Math.max(k, 1);
  const anchoRef = (1 / mayor) * 100;
  const anchoNuevo = (k / mayor) * 100;
  const texto = k === 0.5 ? "½" : `×${formatear(k >= 1 ? k : 1 / k, (k >= 1 ? k : 1 / k) % 1 ? 1 : 0)}`;
  return (
    <Marco titulo={titulo || "variación"} ms={ms} provisional={e.provisional}>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[5cqh]">
        <div className="flex items-baseline gap-[2cqw]">
          <span className="font-extralight leading-none tracking-[-0.04em] text-tinta" style={{ fontSize: "min(26cqh, 16cqw)" }}>
            {texto}
          </span>
          <span className="font-medium text-lima" style={{ fontSize: "min(6cqh, 4cqw)" }}>
            {e.comparativo}
          </span>
        </div>
        <div className="flex flex-col gap-[2.4cqh]">
          {[
            { etq: e.referencia ?? "antes", ancho: anchoRef, viva: false },
            { etq: e.sujeto || "ahora", ancho: anchoNuevo, viva: true },
          ].map((b, i) => (
            <div key={i} className="flex items-center gap-[2cqw]">
              <Dato className={`w-[18cqw] shrink-0 truncate text-right ${b.viva ? "text-tinta" : "text-tinta-3"}`}>{b.etq}</Dato>
              <div className="h-[4.2cqh] flex-1">
                <motion.div
                  className={`h-full rounded-[6px] ${b.viva ? "bg-lima" : "border border-white/20 bg-white/[0.07]"}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(1.2, b.ancho)}%` }}
                  transition={{ duration: 0.7, delay: b.viva ? 0.15 : 0, ease: SALIDA }}
                />
              </div>
            </div>
          ))}
        </div>
        {e.periodo && <Dato className="text-tinta-3">{e.periodo}</Dato>}
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-12 Serie

function PiezaSerie({ escena: e }: PropsPieza<EscenaSerie>) {
  const ult = e.puntos[e.puntos.length - 1];
  const ms = useDibujado(`${e.id}:${firmaDe(ult.m)}`);
  const vals = e.puntos.map((p) => p.m.valor * p.m.factor);
  const max = Math.max(...vals) * 1.12;
  const W = 1000;
  const H = 420;
  const x = (i: number) => 40 + (i / Math.max(1, e.puntos.length - 1)) * (W - 80);
  const y = (v: number) => H - 20 - (v / max) * (H - 150);
  const pts = vals.map((v, i) => [x(i), y(v)] as const);
  const real = e.puntos.filter((p) => !p.proyeccion).length;
  const linea = (desde: number, hasta: number) => pts.slice(desde, hasta).map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const area = `${linea(0, real)} L${pts[real - 1][0]},${H - 20} L${pts[0][0]},${H - 20} Z`;
  const color = e.tono === "empeora" ? VIVO : LIMA;
  return (
    <Marco titulo={["serie", e.sujeto].filter(Boolean).join(" · ")} ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{e.puntos.length} puntos</Dato>}>
      <div className="relative mt-[4cqh] min-h-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <line x1={20} x2={W - 20} y1={H - 20} y2={H - 20} stroke="rgba(255,255,255,0.15)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <motion.path d={area} fill={color} initial={{ opacity: 0 }} animate={{ opacity: 0.08 }} transition={{ duration: 0.6 }} />
          <motion.path
            d={linea(0, real)}
            fill="none"
            stroke={color}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, ease: SALIDA }}
          />
          {pts.map((p, i) => (
            <motion.circle
              key={i}
              cx={p[0]}
              cy={p[1]}
              r={i === pts.length - 1 ? 9 : 6}
              fill={i === pts.length - 1 ? color : "#05060a"}
              stroke={color}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.12 * i }}
            />
          ))}
          {real < pts.length && (
            <path d={linea(real - 1, pts.length)} fill="none" stroke={color} strokeWidth={2} strokeDasharray="6 8" vectorEffect="non-scaling-stroke" opacity={0.7} />
          )}
        </svg>
        {e.puntos.map((p, i) => {
          const esUlt = i === e.puntos.length - 1;
          return (
            <motion.div
              key={p.id}
              className={`absolute flex -translate-y-full flex-col pb-[1.6cqh] ${esUlt ? "-translate-x-[92%] items-end" : i === 0 ? "-translate-x-[8%] items-start" : "-translate-x-1/2 items-center"}`}
              style={{ left: `${(pts[i][0] / W) * 100}%`, top: `${(pts[i][1] / H) * 100}%` }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 * i, duration: 0.3 }}
            >
              <span className={`whitespace-nowrap font-extralight leading-none tracking-[-0.03em] ${esUlt ? "text-tinta" : "text-tinta-2"}`} style={{ fontSize: esUlt ? "min(9cqh, 5.6cqw)" : "min(5.5cqh, 3.6cqw)" }}>
                {textoMagnitud(p.m)}
              </span>
            </motion.div>
          );
        })}
        {e.puntos.map((p, i) => (
          <div key={`t${p.id}`} className="absolute top-full mt-[1.6cqh] -translate-x-1/2 whitespace-nowrap" style={{ left: `${(pts[i][0] / W) * 100}%` }}>
            <Dato className={i === e.puntos.length - 1 ? "text-tinta" : "text-tinta-3"}>
              {p.t}
              {p.proyeccion ? " · proyección" : ""}
            </Dato>
          </div>
        ))}
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-03 Proporción

function Anillo({ m }: { m: ItemMagnitud }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative aspect-square h-[54cqh]">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
        <motion.circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={LIMA}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - Math.min(100, m.valor) / 100) }}
          transition={{ duration: 0.8, ease: SALIDA }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <Valor m={m} tam="min(17cqh, 11cqw)" />
      </div>
    </div>
  );
}

function Persona({ encendida, i }: { encendida: boolean; i: number }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      className="h-full w-full"
      fill="none"
      stroke={encendida ? LIMA : "rgba(255,255,255,0.22)"}
      strokeWidth={1.5}
      strokeLinecap="round"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.025 * i, duration: 0.25 }}
    >
      <circle cx="12" cy="7" r="3.2" fill={encendida ? LIMA : "none"} />
      <path d="M5.5 20.5c.6-4 3.1-6.3 6.5-6.3s5.9 2.3 6.5 6.3" />
    </motion.svg>
  );
}

function PiezaProporcion({ escena: e }: PropsPieza<EscenaProporcion>) {
  const ult = e.partes[e.partes.length - 1];
  const ms = useDibujado(`${e.id}:${firmaDe(ult)}:${e.resto?.pct ?? ""}`);

  if (e.modo === "grilla") {
    const m = e.partes[0];
    const n = Math.round(m.de ?? 10);
    const k = Math.round((m.valor / 100) * n);
    const cols = n <= 10 ? n : n <= 20 ? 10 : Math.ceil(Math.sqrt(n * 2));
    const visibles = Math.min(n, 200);
    return (
      <Marco titulo="proporción" ms={ms} provisional={e.provisional}>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[5cqh]">
          <div className="text-center">
            <div className="font-extralight leading-none tracking-[-0.03em] text-tinta" style={{ fontSize: "min(13cqh, 8cqw)" }}>
              {m.aprox && <span className="text-tinta-3">casi </span>}
              <span className="text-lima">{formatear(k, 0)}</span> de cada {formatear(n, 0)}
            </div>
            {m.etiqueta && (
              <div className="mt-[1.6cqh] font-light text-tinta-2" style={{ fontSize: "min(5cqh, 3.2cqw)" }}>
                {m.etiqueta}
              </div>
            )}
          </div>
          <div className="grid gap-[1.2cqw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, width: `min(${cols * 7}cqw, 84cqw)` }}>
            {Array.from({ length: visibles }, (_, i) => (
              <div key={i} className="aspect-square">
                <Persona encendida={i < k} i={i} />
              </div>
            ))}
          </div>
          <Dato className="text-tinta-3">{pct(m.valor, m.valor % 1 ? 1 : 0)}</Dato>
        </div>
      </Marco>
    );
  }

  if (e.modo === "barra") {
    const segs = [...e.partes.map((m) => ({ id: m.id, etq: m.etiqueta || "—", v: m.valor, dicho: m.dicho })), ...(e.resto && e.resto.pct > 0.4 ? [{ id: "resto", etq: e.resto.etiqueta, v: e.resto.pct, dicho: "el resto" }] : [])];
    let acum = 0;
    return (
      <Marco titulo="composición" ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{segs.length} partes · 100 %</Dato>}>
        <div className="flex min-h-0 flex-1 flex-col justify-center">
          <div className="relative flex h-[16cqh] w-full overflow-hidden rounded-[10px] border border-white/10">
            {segs.map((s, i) => {
              const col = s.id === "resto" ? "rgba(255,255,255,0.10)" : PARTES[i % PARTES.length];
              return (
                <motion.div
                  key={s.id}
                  className="h-full border-r-2 border-noche last:border-r-0"
                  style={{ background: col }}
                  initial={{ width: 0 }}
                  animate={{ width: `${s.v}%` }}
                  transition={{ duration: 0.6, delay: 0.08 * i, ease: SALIDA }}
                />
              );
            })}
          </div>
          <div className="relative mt-[3cqh] h-[20cqh] w-full">
            {segs.map((s, i) => {
              const x = acum;
              acum += s.v;
              const col = s.id === "resto" ? "#a3acba" : PARTES[i % PARTES.length];
              return (
                <motion.div
                  key={s.id}
                  className="absolute top-0 flex flex-col"
                  style={{ left: `${x}%`, maxWidth: `${Math.max(s.v, 14)}%` }}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + 0.08 * i }}
                >
                  <span className="font-extralight leading-none tracking-[-0.03em]" style={{ color: col, fontSize: "min(9cqh, 5.4cqw)" }}>
                    {formatear(s.v, s.v % 1 ? 1 : 0)}
                    <span className="text-[0.55em]">%</span>
                  </span>
                  <span className="mt-[1cqh] truncate font-light text-tinta" style={{ fontSize: "min(4.4cqh, 2.8cqw)" }}>
                    {s.etq}
                  </span>
                  {s.dicho && <Dato className="mt-[0.4cqh] text-tinta-3">{s.dicho}</Dato>}
                </motion.div>
              );
            })}
          </div>
        </div>
      </Marco>
    );
  }

  const m = e.partes[0];
  return (
    <Marco titulo="proporción" ms={ms} provisional={e.provisional}>
      <div className="flex min-h-0 flex-1 items-center justify-center gap-[5cqw]">
        <Anillo m={m} />
        <div className="max-w-[34cqw]">
          {m.dicho && <Dato className="mb-[1.6cqh] text-lima">{m.dicho}</Dato>}
          <div className="font-extralight leading-[1.05] tracking-[-0.02em] text-tinta" style={{ fontSize: "min(7cqh, 4.4cqw)" }}>
            {m.etiqueta || "del total"}
          </div>
        </div>
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-02 Monto

function PiezaMonto({ escena: e }: PropsPieza<EscenaMonto>) {
  const m = e.magnitud;
  const ms = useDibujado(firmaDe(m));
  const p = presentar(m);
  // «diez lucas por mes durante cinco años» → total
  let total: string | null = null;
  if (e.plazo && m.periodo) {
    const meses = { mes: 1, año: 12, semana: 12 / 52, día: 12 / 365 }[m.periodo];
    const plazoMeses = { años: 12, meses: 1, semanas: 12 / 52, días: 12 / 365 }[e.plazo.unidad];
    if (meses && plazoMeses) {
      const t = (m.valor * m.factor * e.plazo.valor * plazoMeses) / meses;
      const tm: ItemMagnitud = { ...m, valor: t, factor: 1, escala: null, aprox: false };
      total = textoMagnitud(tm);
    }
  }
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6cqw] text-center">
      <div className="mb-[2.4cqh] flex items-center gap-[1.4cqw]">
        {e.ronda && (
          <span className="dato rounded-full border border-dashed border-lima px-[1.2cqw] py-[0.4cqh] text-lima" style={{ fontSize: "max(11px, 1.25cqh)" }}>
            ronda
          </span>
        )}
        <Dato className="text-tinta-2">{m.etiqueta || "monto"}</Dato>
      </div>
      <div className="flex items-start font-extralight leading-[0.86] tracking-[-0.045em] text-tinta" style={{ fontSize: "min(34cqh, 21cqw)" }}>
        {m.unidadAntes && (
          <motion.span
            className="mr-[0.14em] mt-[0.1em] text-[0.26em] font-medium tracking-normal text-lima"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, ease: SALIDA }}
          >
            {m.unidad}
          </motion.span>
        )}
        {m.aprox && <span className="mr-[0.06em] self-center text-[0.5em] text-tinta-3">~</span>}
        <Cuenta valor={p.valor} decimales={p.decimales} />
        {!m.unidadAntes && <span className="ml-[0.1em] self-end text-[0.3em] text-lima">{m.unidad}</span>}
      </div>
      <div className="mt-[2.2cqh] flex items-baseline gap-[1.4cqw]">
        {p.escala && (
          <span className="font-medium tracking-[-0.01em] text-lima" style={{ fontSize: "min(5.2cqh, 3.6cqw)" }}>
            {p.escala}
          </span>
        )}
        {m.periodo && (
          <span className="font-mono text-tinta-2" style={{ fontSize: "min(3.6cqh, 2.4cqw)" }}>
            /{m.periodo}
          </span>
        )}
      </div>
      {e.plazo && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-[2.4cqh] flex items-baseline gap-[1.6cqw]">
          <Dato className="text-tinta-2">durante {textoMagnitud(e.plazo).replace(/^~/, "")}</Dato>
          {total && <Dato className="text-lima">≈ {total} en total</Dato>}
        </motion.div>
      )}
      <Dato className="mt-[3cqh] text-tinta-3">
        {e.provisional ? "borrador · " : ""}
        {ms === undefined ? "midiendo…" : `${Math.round(ms)} ms desde la palabra`}
      </Dato>
    </div>
  );
}

// ---------------------------------------------------------------- P-16 Mercado

function PiezaMercado({ escena: e }: PropsPieza<EscenaMercado>) {
  const niveles = e.niveles;
  const ultDicho = niveles.reduce((a, b) => (b.m.pos > a.m.pos ? b : a));
  const ms = useDibujado(`${e.id}:${firmaDe(ultDicho.m)}`);
  const max = niveles[0].m.valor * niveles[0].m.factor;
  // Área ∝ monto, con piso para que el más chico se vea.
  const radio = (v: number) => Math.max(0.2, Math.sqrt(v / max));
  const R = 40; // cqh
  return (
    <Marco titulo="mercado" ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{niveles.map((n) => n.sigla).join(" › ")}</Dato>}>
      <div className="flex min-h-0 flex-1 items-center justify-center gap-[6cqw]">
        <div className="relative shrink-0" style={{ width: `${R * 2}cqh`, height: `${R * 2}cqh` }}>
          {niveles.map((n, i) => {
            const r = radio(n.m.valor * n.m.factor) * R;
            return (
              <motion.div
                key={n.id}
                className="absolute left-1/2 rounded-full border"
                style={{
                  width: `${r * 2}cqh`,
                  height: `${r * 2}cqh`,
                  bottom: 0,
                  marginLeft: `${-r}cqh`,
                  borderColor: [LIMA, MENTA, CIAN][i],
                  background: i === niveles.length - 1 ? "rgba(212,255,58,0.10)" : "transparent",
                }}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.12 * i, ease: SALIDA }}
              />
            );
          })}
        </div>
        <div className="flex flex-col gap-[4cqh]">
          {niveles.map((n, i) => (
            <motion.div key={n.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + 0.12 * i }}>
              <div className="flex items-baseline gap-[1.2cqw]">
                <span className="font-mono" style={{ color: [LIMA, MENTA, CIAN][i], fontSize: "max(12px, 1.9cqh)" }}>
                  {n.sigla}
                </span>
                <Dato className="text-tinta-3">{n.etiqueta}</Dato>
              </div>
              <Valor m={n.m} tam={i === 0 ? "min(11cqh, 7cqw)" : "min(9cqh, 5.6cqw)"} />
            </motion.div>
          ))}
        </div>
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-15 Embudo

function PiezaEmbudo({ escena: e }: PropsPieza<EscenaEmbudo>) {
  const ult = e.etapas[e.etapas.length - 1];
  const ms = useDibujado(`${e.id}:${firmaDe(ult.m)}`);
  const max = e.etapas[0].m.valor;
  const n = e.etapas.length;
  const W = 600;
  const alto = 100;
  const gap = 14;
  const ancho = (v: number) => Math.max(0.14, Math.sqrt(v / max)) * W;
  const conv = (e.etapas[n - 1].m.valor / max) * 100;
  return (
    <Marco titulo="embudo" ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">conversión total {formatear(conv, conv < 10 ? 1 : 0)} %</Dato>}>
      <div className="mt-[3cqh] flex min-h-0 flex-1 items-center justify-center gap-[3cqw]">
        <svg viewBox={`0 0 ${W} ${n * alto + (n - 1) * gap}`} className="h-full max-h-[62cqh] w-auto shrink-0 overflow-visible">
          {e.etapas.map((et, i) => {
            const a = ancho(et.m.valor);
            const b = i < n - 1 ? ancho(e.etapas[i + 1].m.valor) : a * 0.86;
            const y = i * (alto + gap);
            const pts = `${(W - a) / 2},${y} ${(W + a) / 2},${y} ${(W + b) / 2},${y + alto} ${(W - b) / 2},${y + alto}`;
            const ultima = i === n - 1;
            return (
              <motion.polygon
                key={et.id}
                points={pts}
                fill={ultima ? LIMA : "#ffffff"}
                fillOpacity={ultima ? 1 : 0.05 + 0.03 * i}
                stroke={ultima ? LIMA : "rgba(255,255,255,0.35)"}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 * i, duration: 0.35, ease: SALIDA }}
              />
            );
          })}
        </svg>
        <div className="flex h-full max-h-[62cqh] flex-col justify-around">
          {e.etapas.map((et, i) => (
            <motion.div key={et.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 * i + 0.1 }}>
              <div className="flex items-baseline gap-[1.2cqw]">
                <span className={`font-extralight leading-none tracking-[-0.03em] ${i === n - 1 ? "text-tinta" : "text-tinta-2"}`} style={{ fontSize: "min(8cqh, 5cqw)" }}>
                  <Cuenta valor={et.m.valor} />
                </span>
                <span className="font-light text-tinta" style={{ fontSize: "min(4cqh, 2.6cqw)" }}>
                  {et.etiqueta}
                </span>
              </div>
              {i > 0 && (
                <Dato className="mt-[0.6cqh] text-lima">
                  {formatear((et.m.valor / e.etapas[i - 1].m.valor) * 100, 0)} % de la etapa anterior
                </Dato>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-10 Medidor / rango

function PiezaMedidor({ escena: e }: PropsPieza<EscenaMedidor>) {
  const ult = e.marcas[e.marcas.length - 1];
  const ms = useDibujado(`${e.id}:${ult?.valor ?? ""}:${e.banda?.join("-") ?? ""}:${e.umbral?.valor ?? ""}`);
  const span = e.max - e.min || 1;
  const x = (v: number) => Math.min(100, Math.max(0, ((v - e.min) / span) * 100));
  const fmtV = (v: number) => {
    const d = Math.abs(v) < 10 && v % 1 ? 1 : 0;
    const n = formatear(v, d);
    if (e.unidadAntes) return `${e.unidad} ${n}${e.escala ? ` ${e.escala}` : ""}`;
    return `${n}${e.escala ? ` ${e.escala}` : ""}${e.unidad ? (esPegada(e.unidad) ? e.unidad : ` ${e.unidad}`) : ""}`;
  };
  // Marcas de la regla
  const ticks: number[] = [];
  if (e.modo === "escala") for (let v = e.min; v <= e.max; v += e.max - e.min <= 10 ? 1 : 10) ticks.push(v);
  else {
    const paso = niceStep(span / 6);
    for (let v = Math.ceil(e.min / paso) * paso; v <= e.max + 1e-9; v += paso) ticks.push(v);
  }
  const principal =
    e.modo === "rango" && e.banda
      ? `${fmtV(e.banda[0]).replace(/\s?[^\d\s,.]+$/, "")} – ${fmtV(e.banda[1])}`
      : ult
        ? `${/^m[aá]s de/.test(ult.etiqueta) ? "> " : ""}${fmtV(ult.valor)}`
        : e.modo === "escala"
          ? `${e.min} – ${e.max}`
          : "";
  return (
    <Marco titulo={e.modo === "escala" ? "escala" : e.modo === "rango" ? "rango" : e.modo === "meta" ? "meta" : "medidor"} ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{e.titulo}</Dato>}>
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        {e.modo === "escala" ? (
          <div className="mb-[8cqh] font-extralight leading-[1.05] tracking-[-0.02em] text-tinta" style={{ fontSize: "min(8cqh, 5cqw)" }}>
            ¿{e.titulo.replace(/^¿/, "").replace(/\?$/, "")}?
          </div>
        ) : (
          <div className="mb-[8cqh] flex items-baseline gap-[2cqw]">
            <span className="font-extralight leading-none tracking-[-0.04em] text-tinta" style={{ fontSize: "min(20cqh, 12cqw)" }}>
              {principal}
            </span>
            {e.modo === "meta" && ult && <span className="font-medium text-lima" style={{ fontSize: "min(5cqh, 3.4cqw)" }}>{ult.etiqueta}</span>}
          </div>
        )}
        {e.modo === "escala" ? (
          <div className="flex w-full justify-between">
            {ticks.map((t, i) => (
              <motion.div
                key={t}
                className="flex aspect-square w-[6.2cqw] items-center justify-center rounded-full border border-lima/50 font-extralight text-tinta"
                style={{ fontSize: "min(5cqh, 3.2cqw)" }}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, duration: 0.3, ease: SALIDA }}
              >
                {t}
              </motion.div>
            ))}
          </div>
        ) : (
        <>
        <div className="relative h-[3cqh] w-full">
          <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/20" />
          {e.zonas?.map((z) => (
            <div
              key={z.etiqueta}
              className="absolute top-0 h-full rounded-[4px]"
              style={{ left: `${x(z.desde)}%`, width: `${x(z.hasta) - x(z.desde)}%`, background: z.alerta ? "rgba(255,77,109,0.16)" : "rgba(255,255,255,0.06)" }}
            >
              <Dato className={`absolute bottom-full mb-[1cqh] whitespace-nowrap ${z.alerta ? "text-vivo" : "text-tinta-3"}`}>{z.etiqueta}</Dato>
            </div>
          ))}
          {e.banda && (
            <motion.div
              className="absolute top-0 h-full rounded-[4px] bg-lima"
              initial={{ left: `${x((e.banda[0] + e.banda[1]) / 2)}%`, width: 0 }}
              animate={{ left: `${x(e.banda[0])}%`, width: `${x(e.banda[1]) - x(e.banda[0])}%` }}
              transition={{ duration: 0.6, ease: SALIDA }}
            />
          )}
          {e.modo === "meta" && ult && (
            <motion.div className="absolute left-0 top-0 h-full rounded-[4px] bg-lima" initial={{ width: 0 }} animate={{ width: `${x(ult.valor)}%` }} transition={{ duration: 0.7, ease: SALIDA }} />
          )}
          {e.umbral && (
            <div className="absolute top-[-2cqh] h-[7cqh] w-[2px] bg-vivo" style={{ left: `${x(e.umbral.valor)}%` }}>
              <Dato className="absolute left-[0.8cqw] top-[-0.4cqh] whitespace-nowrap text-vivo">
                {e.zonas?.some((z) => z.etiqueta === e.umbral!.etiqueta) ? "" : e.umbral.etiqueta} {e.modo === "meta" ? fmtV(e.umbral.valor) : ""}
              </Dato>
            </div>
          )}
          {e.modo !== "meta" &&
            e.marcas.map((mk, i) => (
              <motion.div
                key={mk.id}
                className="absolute top-1/2"
                initial={{ left: `${x(e.min)}%`, opacity: 0 }}
                animate={{ left: `${x(mk.valor)}%`, opacity: 1 }}
                transition={{ duration: 0.7, delay: 0.1 * i, ease: SALIDA }}
              >
                <div className={`absolute left-0 size-[3.2cqh] -translate-x-1/2 -translate-y-1/2 rounded-full ${i === e.marcas.length - 1 ? "bg-lima" : "border-2 border-lima bg-noche"}`} />
                <div className="absolute left-0 top-[3cqh] -translate-x-1/2 whitespace-nowrap text-center">
                  <div className="font-light text-tinta" style={{ fontSize: "min(4.4cqh, 2.8cqw)" }}>
                    {fmtV(mk.valor)}
                  </div>
                  {mk.etiqueta && e.marcas.length > 1 && <Dato className="text-tinta-3">{mk.etiqueta}</Dato>}
                </div>
              </motion.div>
            ))}
        </div>
        <div className="relative mt-[2cqh] h-[3cqh] w-full">
          {ticks.map((t) => (
            <div key={t} className="absolute top-0 -translate-x-1/2" style={{ left: `${x(t)}%` }}>
              <div className="mx-auto h-[1.2cqh] w-px bg-white/25" />
              <div className="dato mt-[0.6cqh] text-tinta-3" style={{ fontSize: "max(10px, 1.1cqh)", marginTop: e.modo !== "meta" && e.marcas.length ? "8cqh" : undefined }}>
                {formatear(t, t % 1 ? 1 : 0)}
              </div>
            </div>
          ))}
        </div>
        </>
        )}
      </div>
    </Marco>
  );
}

function niceStep(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v || 1)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

// ---------------------------------------------------------------- P-11 Equivalencia

function Glifo({ icono, color = LIMA }: { icono: Icono; color?: string }) {
  const d: Record<Icono, ReactNode> = {
    casa: <path d="M4 11 12 4.5 20 11v8.5H4z M10 19.5v-5h4v5" />,
    persona: (
      <>
        <circle cx="12" cy="7" r="3.2" />
        <path d="M5.5 20.5c.6-4 3.1-6.3 6.5-6.3s5.9 2.3 6.5 6.3" />
      </>
    ),
    auto: <path d="M4 15.5v-3l2-4.5h12l2 4.5v3zM4 15.5V18h3v-2.5M20 15.5V18h-3v-2.5M4 12.5h16" />,
    tierra: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c2.4 2.4 2.4 13.6 0 16M12 4c-2.4 2.4-2.4 13.6 0 16" />
      </>
    ),
    cancha: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="1" />
        <path d="M12 6v12" />
        <circle cx="12" cy="12" r="2.4" />
      </>
    ),
    pileta: <path d="M3 9h18v9H3zM3 13c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0" />,
    arbol: <path d="M12 21v-6M12 3.5 6 13h12z" />,
    colectivo: <path d="M5 4.5h14v12.5H5zM5 11h14M7.5 17v2.5M16.5 17v2.5M8 14h.01M16 14h.01" />,
    avion: <path d="M3 13.5 21 8l-2 3.5-6 1.5-2.5 6-1.5-.5.5-5L5 14.5z" />,
    ciudad: <path d="M3 20.5h18M5 20.5V10h5v10.5M10 20.5V5h6v15.5M16 20.5V12h3v8.5" />,
    botella: <path d="M10 3h4v3.5l1.5 2.5v11.5h-7V9L10 6.5z" />,
    punto: <circle cx="12" cy="12" r="5" />,
  };
  return (
    <svg viewBox="0 0 24 24" className="h-full w-full" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {d[icono]}
    </svg>
  );
}

function PiezaEquivalencia({ escena: e }: PropsPieza<EscenaEquivalencia>) {
  const n = e.n.valor * e.n.factor;
  const ms = useDibujado(`${e.id}:${n}:${e.objeto}`);
  const repetir = n <= 60 && Number.isInteger(n);
  const cols = n <= 10 ? n : Math.ceil(Math.sqrt(n * 2.2));
  return (
    <Marco titulo="equivalencia" ms={ms} provisional={e.provisional}>
      <div className="flex min-h-0 flex-1 items-center justify-center gap-[5cqw]">
        <div className="max-w-[44cqw]">
          {e.original && (
            <div className="mb-[2cqh] flex items-baseline gap-[1.2cqw]">
              <span className="font-extralight tracking-[-0.03em] text-tinta-2" style={{ fontSize: "min(8cqh, 5cqw)" }}>
                {textoMagnitud(e.original)}
              </span>
              <span className="font-extralight text-tinta-3" style={{ fontSize: "min(8cqh, 5cqw)" }}>
                ≈
              </span>
            </div>
          )}
          <div className="flex items-baseline gap-[1.4cqw]">
            {!e.original && <span className="font-extralight text-tinta-3" style={{ fontSize: "min(10cqh, 6.4cqw)" }}>≈</span>}
            <Valor m={{ ...e.n, unidad: "" }} tam="min(20cqh, 12cqw)" />
            {e.n.etiqueta === "veces" && <span className="font-extralight text-lima" style={{ fontSize: "min(10cqh, 6.4cqw)" }}>×</span>}
          </div>
          <div className="mt-[1.6cqh] font-medium text-lima" style={{ fontSize: "min(6cqh, 4cqw)" }}>
            {e.objeto}
          </div>
        </div>
        {repetir ? (
          <div className="grid gap-[0.8cqw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, width: `min(${cols * 6}cqw, 40cqw)` }}>
            {Array.from({ length: n }, (_, i) => (
              <motion.div key={i} className="aspect-square" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.02 * i, duration: 0.25 }}>
                <Glifo icono={e.icono} />
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="relative">
            <motion.div className="h-[38cqh] w-[38cqh]" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.45, ease: SALIDA }}>
              <Glifo icono={e.icono} />
            </motion.div>
            <span className="absolute bottom-0 right-[-2cqw] font-mono text-lima" style={{ fontSize: "max(14px, 3cqh)" }}>
              ×{formatear(n, 0)}
            </span>
          </div>
        )}
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-14 Lista de cantidades

function PiezaLista({ escena: e }: PropsPieza<EscenaLista>) {
  const ult = e.items[e.items.length - 1];
  const ms = useDibujado(`${e.id}:${firmaDe(ult)}`);
  const cantidad = (m: ItemMagnitud) => {
    const p = presentar(m);
    const n = formatear(p.valor, p.decimales);
    if (m.familia.startsWith("cosa:")) return n;
    return `${n}${p.escala ? ` ${p.escala}` : ""} ${m.unidad}`;
  };
  return (
    <Marco titulo="lista" ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{e.items.length} ítems</Dato>}>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[2.6cqh]">
        {e.items.map((m, i) => (
          <motion.div
            key={m.id}
            className="flex items-center gap-[2.4cqw] border-b border-white/10 pb-[2cqh]"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.06 * i, duration: 0.3, ease: SALIDA }}
          >
            <svg viewBox="0 0 24 24" className="h-[4.4cqh] w-[4.4cqh] shrink-0" fill="none" stroke={LIMA} strokeWidth={1.5} strokeLinecap="round">
              <circle cx="12" cy="12" r="9" opacity={0.6} />
              <motion.path d="M7.5 12.5 10.5 15.5 16.5 9" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15 + 0.06 * i, duration: 0.3 }} />
            </svg>
            <span className="w-[22cqw] shrink-0 font-mono tabular-nums text-lima" style={{ fontSize: "min(4.6cqh, 3cqw)" }}>
              {m.aprox ? "~" : ""}
              {cantidad(m)}
            </span>
            <span className={`font-extralight tracking-[-0.02em] ${i === e.items.length - 1 ? "text-tinta" : "text-tinta-2"}`} style={{ fontSize: "min(7cqh, 4.4cqw)" }}>
              {m.etiqueta}
            </span>
          </motion.div>
        ))}
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-13 Ranking

const ORD = ["", "1.º", "2.º", "3.º", "4.º", "5.º", "6.º", "7.º", "8.º", "9.º", "10.º"];
function PiezaRanking({ escena: e }: PropsPieza<EscenaRanking>) {
  const ms = useDibujado(`${e.id}:${e.posicion}`);
  const filas = Math.max(5, Math.min(10, e.posicion + 2));
  return (
    <Marco titulo="ranking" ms={ms} provisional={e.provisional} extra={<Dato className="text-lima">{e.contexto}</Dato>}>
      <div className="flex min-h-0 flex-1 items-center gap-[6cqw]">
        <div>
          <div className="font-extralight leading-[0.86] tracking-[-0.05em] text-tinta" style={{ fontSize: "min(40cqh, 24cqw)" }}>
            <Cuenta valor={e.posicion} ms={400} />
          </div>
          <Dato className="mt-[1cqh] text-tinta-2">{["", "primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"][e.posicion] ?? `${e.posicion}.º`} puesto</Dato>
          {e.entidad && (
            <div className="mt-[2cqh] font-medium text-lima" style={{ fontSize: "min(6cqh, 4cqw)" }}>
              {e.entidad}
            </div>
          )}
          {e.total && <Dato className="mt-[1cqh] text-tinta-3">de {formatear(e.total, 0)}</Dato>}
        </div>
        <div className="flex h-full max-h-[60cqh] flex-1 flex-col justify-center gap-[1cqh]">
          {Array.from({ length: filas }, (_, k) => {
            const p = k + 1;
            const foco = p === e.posicion;
            return (
              <motion.div
                key={p}
                className={`flex items-center gap-[2cqw] rounded-[8px] px-[1.6cqw] ${foco ? "bg-lima text-noche" : "text-tinta-3"}`}
                style={{ height: `${60 / filas - 1}cqh` }}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: foco ? 1 : 0.7 - k * 0.04, x: 0 }}
                transition={{ delay: 0.04 * k, duration: 0.3 }}
              >
                <span className="w-[5cqw] font-mono tabular-nums" style={{ fontSize: "max(11px, 1.6cqh)" }}>
                  {ORD[p] ?? `${p}.º`}
                </span>
                <span className={`h-[0.4cqh] flex-1 rounded-full ${foco ? "bg-noche/30" : "bg-white/10"}`} style={{ maxWidth: `${100 - k * 7}%` }} />
                {foco && (
                  <span className="font-medium" style={{ fontSize: "max(12px, 2.2cqh)" }}>
                    {e.entidad}
                  </span>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- P-09 Versus

function PiezaVersus({ escena: e }: PropsPieza<EscenaVersus>) {
  const ms = useDibujado(`${e.id}:${e.der.titulo}:${e.der.puntos.join("|")}`);
  const lado = (l: EscenaVersus["izq"], i: number) => (
    <motion.div className="flex flex-1 flex-col justify-center px-[3cqw]" initial={{ opacity: 0, x: i ? 30 : -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.12, duration: 0.35, ease: SALIDA }}>
      <Dato className={i ? "text-cian" : "text-lima"}>{l.titulo}</Dato>
      {l.puntos.length ? (
        l.puntos.map((p) => (
          <div key={p} className="mt-[2.4cqh] font-extralight leading-[1.08] tracking-[-0.02em] text-tinta" style={{ fontSize: "min(8.5cqh, 5.2cqw)" }}>
            {p}
          </div>
        ))
      ) : (
        <div className="mt-[2cqh] font-extralight leading-none tracking-[-0.03em] text-tinta" style={{ fontSize: "min(14cqh, 9cqw)" }}>
          {l.titulo}
        </div>
      )}
    </motion.div>
  );
  return (
    <Marco titulo="versus" ms={ms} provisional={e.provisional}>
      <div className="relative flex min-h-0 flex-1 items-stretch">
        {lado(e.izq, 0)}
        <div className="relative flex w-[6cqw] shrink-0 items-center justify-center">
          <motion.div className="absolute inset-y-[8%] w-px bg-white/20" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.4 }} />
          <span className="dato relative bg-noche px-[0.6cqw] py-[1cqh] text-tinta-3" style={{ fontSize: "max(11px, 1.4cqh)" }}>
            vs
          </span>
        </div>
        {lado(e.der, 1)}
      </div>
    </Marco>
  );
}

// ---------------------------------------------------------------- registro

const ult = <T,>(a: T[]) => a[a.length - 1];

registrarPieza<EscenaVariacion>({
  tipo: "variacion",
  nombre: "Variación",
  Componente: PiezaVariacion,
  resumen: (e) =>
    e.modo === "valores" && e.desde && e.hasta
      ? `${textoMagnitud(e.desde)} → ${textoMagnitud(e.hasta)}${e.sujeto ? ` · ${e.sujeto}` : ""}`
      : e.modo === "delta" && e.delta
        ? `${e.sube ? "+" : "−"}${textoMagnitud(e.delta)}${e.sujeto ? ` · ${e.sujeto}` : ""}`
        : `×${formatear(e.factor ?? 1, 1)} ${e.comparativo ?? ""} · ${e.sujeto || e.referencia || ""}`,
});
registrarPieza<EscenaSerie>({
  tipo: "serie",
  nombre: "Serie",
  Componente: PiezaSerie,
  resumen: (e) => e.puntos.map((p) => textoMagnitud(p.m)).join(" → "),
});
registrarPieza<EscenaProporcion>({
  tipo: "proporcion",
  nombre: "Proporción",
  Componente: PiezaProporcion,
  resumen: (e) => e.partes.map((m) => `${m.dicho ?? pct(m.valor)}${m.etiqueta ? ` ${m.etiqueta}` : ""}`).join(" · "),
});
registrarPieza<EscenaMonto>({
  tipo: "monto",
  nombre: "Monto",
  Componente: PiezaMonto,
  resumen: (e) => `${textoMagnitud(e.magnitud)}${e.magnitud.periodo ? `/${e.magnitud.periodo}` : ""}${e.magnitud.etiqueta ? ` · ${e.magnitud.etiqueta}` : ""}`,
});
registrarPieza<EscenaMercado>({
  tipo: "mercado",
  nombre: "Mercado",
  Componente: PiezaMercado,
  resumen: (e) => e.niveles.map((n) => `${n.sigla} ${textoMagnitud(n.m)}`).join(" › "),
});
registrarPieza<EscenaEmbudo>({
  tipo: "embudo",
  nombre: "Embudo",
  Componente: PiezaEmbudo,
  resumen: (e) => e.etapas.map((s) => formatear(s.m.valor, 0)).join(" › "),
});
registrarPieza<EscenaMedidor>({
  tipo: "medidor",
  nombre: "Medidor",
  Componente: PiezaMedidor,
  resumen: (e) => `${e.titulo}${ult(e.marcas) ? ` · ${formatear(ult(e.marcas).valor, 1)}` : e.banda ? ` · ${e.banda.join("–")}` : ""}`,
});
registrarPieza<EscenaEquivalencia>({
  tipo: "equivalencia",
  nombre: "Equivalencia",
  Componente: PiezaEquivalencia,
  resumen: (e) => `≈ ${formatear(e.n.valor * e.n.factor, 0)} ${e.objeto}`,
});
registrarPieza<EscenaLista>({
  tipo: "lista",
  nombre: "Lista",
  Componente: PiezaLista,
  resumen: (e) => e.items.map((m) => m.etiqueta).join(", "),
});
registrarPieza<EscenaRanking>({
  tipo: "ranking",
  nombre: "Ranking",
  Componente: PiezaRanking,
  resumen: (e) => `${e.posicion}.º ${e.entidad} ${e.contexto}`.trim(),
});
registrarPieza<EscenaVersus>({
  tipo: "versus",
  nombre: "Versus",
  Componente: PiezaVersus,
  resumen: (e) => `${e.izq.puntos[0] ?? e.izq.titulo} vs. ${e.der.puntos[0] ?? e.der.titulo}`,
});
