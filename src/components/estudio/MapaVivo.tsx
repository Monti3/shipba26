"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Mapa, FotoVisual } from "@/core/dominio/visual";

// Símbolos locales. Ninguna ruta, estilo o instrucción ejecutable proviene del modelo.
const simbolos: Record<Mapa["objetos"][number]["forma"], string> = {
  persona: "M0 -24a9 9 0 1 0 .01 0 M-18 20v-8q1-11 18-11t18 11v8Z",
  grupo: "M0 -23a7 7 0 1 0 .01 0 M-13 18v-8q1-11 13-11t13 11v8Z M-20 -12v7m40-7v7M-23 16v-9m46 9v-9",
  corazon: "M0 21C-56 -14 -13 -34 0 -13C13 -34 56 -14 0 21Z M-18 0h10l5-8 6 16 4-8h11",
  pulmon: "M0 -24v20l-13 9M0-4l13 9M-6 -10Q-22 -7 -23 15Q-22 24 -6 15ZM6 -10Q22 -7 23 15Q22 24 6 15Z",
  gota: "M0 -24Q-34 15 0 23Q34 15 0 -24ZM-10 5q0 8 9 9",
  moneda: "M0 -23a23 23 0 1 0 .01 0M8 -9H-3Q-15 -5 -4 0L4 1Q15 6 4 11H-8M0 -15V15",
  tienda: "M-21 0v20h42V0M-24 -2l5-15h38l5 15Z M-6 20V6H6V20",
  paquete: "M0 -23l21 12v24L0 24l-21-11v-24ZM-21 -11L0 1l21-12M0 1v23M-10 -17 10 -5",
  nube: "M-16 15A10 10 0 0 1 -16 -5A16 16 0 0 1 15 -5A10 10 0 0 1 16 15Z",
  servidor: "M-22 -19H22V-3H-22ZM-22 3H22V19H-22ZM-14 -11h4M-14 11h4",
  base: "M-20 -15a20 8 0 1 0 40 0a20 8 0 1 0 -40 0V15a20 8 0 0 0 40 0V-15M-20 0a20 8 0 0 0 40 0",
  reloj: "M0 -23a23 23 0 1 0 .01 0M0-15V0L10 6",
  objetivo: "M0 -22a22 22 0 1 0 .01 0M0 -12a12 12 0 1 0 .01 0M0 0L22 -22",
  sol: "M0 -13a13 13 0 1 0 .01 0M0-24v5M0 24v-5M-24 0h5M24 0h-5M-17-17l4 4M17-17l-4 4M-17 17l4-4M17 17l-4-4",
  luna: "M5 -21A22 22 0 1 0 21 8A22 22 0 0 1 5 -21Z",
  energia: "M3 -24L-17 3H-2L-5 24L17 -4H2Z",
  nucleo: "M0-7a7 7 0 1 0 .01 0M-22 12C-7 36 33 -5 20 -15S-33 -9 -22 12ZM-22 -12C-7 -36 33 5 20 15S-33 9 -22 -12Z",
  planta: "M0 23V-3Q0-23 23-22Q22 0 0 0Q0-14-22-14Q-22 5 0 6",
  libro: "M0 19Q-10 13-22 15V-17Q-10-19 0-13Q10-19 22-17V15Q10 13 0 19V-13",
};
function enlaces(m: Mapa): number[][] {
  const n = m.objetos.length;
  switch (m.relacion) {
    case "red":
      return m.enlaces;
    case "magnitudes":
      return [];
    case "ramas":
      return m.objetos.slice(1).map((_, i) => [0, i + 1]);
    case "convergencia":
      return m.objetos.slice(1).map((_, i) => [i, n - 1]);
    default:
      return m.objetos.map((_, i) => [i, (i + 1) % n]).slice(0, m.relacion === "ciclo" ? n : n - 1);
  }
}
export function MapaVivo({ mapa: m, foto, pausa }: { mapa: Mapa; foto: FotoVisual; pausa?: boolean }) {
  const id = useId().replaceAll(":", "");
  const ref = useRef<SVGSVGElement>(null);
  const [vertical, setVertical] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    const ob = new ResizeObserver(() => setVertical(el.clientHeight > el.clientWidth));
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current!;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (pausa || query.matches) el.pauseAnimations();
      else el.unpauseAnimations();
    };
    update();
    query.addEventListener("change", update);
    const raf = requestAnimationFrame(() => {
      if (!document.hidden && el.clientWidth)
        performance.mark("lg:frame", { detail: { plano: "mapa", rev: foto.rev, epoch: foto.epoch, motor: "SVG" } });
    });
    return () => {
      cancelAnimationFrame(raf);
      query.removeEventListener("change", update);
    };
  }, [pausa, foto.rev, foto.epoch]);
  const N = m.objetos.length,
    W = vertical ? 600 : 1100,
    H = vertical ? 960 : 600;
  const barras = m.relacion === "magnitudes",
    linea = m.relacion === "ruta" || barras;
  const max = Math.max(1e-10, ...m.objetos.map((o) => o.cantidad ?? 0));
  const puntos = m.objetos.map((o, i) => {
    const t = i / (N - 1),
      angle = (i * 2 * Math.PI) / N - Math.PI / 2;
    if (vertical && N === 2 && !barras) return [W / 2, 250 + 400 * t];
    if (!vertical && N === 2) return [W * (0.27 + 0.46 * t), barras ? H - 135 : H * 0.48];
    if (linea && N < 4 && !vertical) return [175 + t * (W - 350), barras ? H - 135 : H * 0.48];
    if (linea)
      return vertical ? [barras ? 125 : W / 2, 132 + t * (H - 260)] : [115 + t * (W - 230), barras ? H - 143 : H / 2];
    if (m.relacion === "ramas" || m.relacion === "convergencia") {
      const raiz = m.relacion === "ramas" ? 0 : N - 1;
      const p = N === 2 ? 0.5 : (raiz === 0 ? i - 1 : i) / (N - 2);
      return vertical
        ? [i === raiz ? W / 2 : 90 + p * (W - 180), i === raiz ? 230 : 670]
        : [i === raiz ? 230 : 810, i === raiz ? H / 2 : 66 + p * (H - 154)];
    }
    return [W / 2 + W * 0.32 * Math.cos(angle), H * 0.46 + H * 0.32 * Math.sin(angle)];
  });
  const size = N > 4 ? 0.72 : !vertical && !barras && N <= 3 && linea ? 1.65 : N === 2 && !barras ? 1.5 : 1;
  return (
    <div
      data-testid="escena-viva"
      data-plano="mapa"
      data-motor="SVG"
      data-rev={foto.rev}
      className="absolute inset-0"
      style={{ background: "radial-gradient(ellipse at 50% 47%,#102444,#040815 70%,#020309)" }}
    >
      <svg
        ref={ref}
        role="img"
        aria-label={m.objetos.map((o) => o.nombre).join(", ")}
        className="h-full w-full"
        viewBox={`0 0 ${W} ${H}`}
      >
        <defs>
          {["#45dcff", "#ffb441"].map((c, i) => (
            <linearGradient key={c} id={id + "coin" + i}>
              <stop stopColor={c} />
              <stop offset=".19" stopColor="#fff" />
              <stop offset=".28" stopColor={c} />
              <stop offset=".82" stopColor="#101835" />
              <stop offset="1" stopColor={c} />
            </linearGradient>
          ))}
          <pattern id={id + "grid"} width="32" height="32" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".9" fill="#9cefff" opacity=".23" />
          </pattern>
          {["#6ae8ff", "#ffb961"].map((c, i) => (
            <radialGradient key={c} id={id + i} cx=".35" cy=".2" r=".85">
              <stop stopColor={c} stopOpacity=".64" />
              <stop offset=".7" stopColor={c} stopOpacity=".06" />
              <stop offset="1" stopColor={c} stopOpacity=".32" />
            </radialGradient>
          ))}
        </defs>
        <rect width={W} height={H} fill={`url(#${id}grid)`} />
        {enlaces(m).map(([a, b]) => {
          const [x, y] = puntos[a],
            [u, v] = puntos[b],
            l = Math.hypot(u - x, v - y),
            dx = (u - x) / l,
            dy = (v - y) / l;
          const curva = m.relacion === "ciclo" || m.relacion === "red" ? Math.min(145, l * 0.34) : 0;
          const path = `M${x + dx * 53 * size} ${y + dy * 53 * size} Q${(x + u) / 2 + dy * curva} ${(y + v) / 2 - dx * curva} ${u - dx * 57 * size} ${v - dy * 57 * size}`;
          return (
            <g key={a + "-" + b}>
              <path d={path} stroke="#6ee7ff" strokeWidth="8" opacity=".09" fill="none" />
              <path d={path} stroke="#76e5ff" strokeWidth="2" opacity=".68" fill="none" />
              <path
                d="M-8 -5L2 0L-8 5"
                fill="none"
                stroke="#81efff"
                strokeWidth="3"
                transform={`translate(${u - dx * 57 * size} ${v - dy * 57 * size}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
              />
              <circle r="5" fill="white" style={{ filter: "drop-shadow(0 0 6px #39e9ff)" }}>
                <animateMotion path={path} dur="1.9s" repeatCount="indefinite" begin={-a * 0.37 + "s"} />
              </circle>
            </g>
          );
        })}
        {m.objetos.map((o, i) => {
          const [x, y] = puntos[i],
            f = m.foco === i,
            color = f ? "#ffbe73" : "#76efff";
          const len = ((o.cantidad ?? 0) / max) * (vertical ? 270 : 245);
          const numeric =
            o.cantidad === null
              ? ""
              : o.cantidad.toLocaleString("es-AR", { maximumFractionDigits: 6 }) + " " + (m.unidad ?? "");
          return (
            <g key={o.nombre} style={{ transform: `translate(${x}px,${y}px)`, transition: "none" }}>
              {barras && !vertical && o.cantidad !== null && Number.isInteger(o.cantidad) && max <= 24
                ? Array.from({ length: o.cantidad }, (_, j) => {
                    const dy = 245 / max,
                      top = -65 - (j + 1) * dy;
                    return (
                      <g key={j} transform={`translate(0 ${top})`}>
                        <path
                          d={`M-59 0v${dy - 2}a59 10 0 0 0 118 0V0`}
                          fill={`url(#${id}coin${Number(f)})`}
                          stroke={color}
                          strokeWidth=".75"
                        />
                        <ellipse rx="59" ry="10" fill={color} fillOpacity=".72" stroke={color} />
                        <ellipse rx="47" ry="7.5" fill="none" stroke="#fff" strokeOpacity=".4" />
                      </g>
                    );
                  })
                : barras && (
                    <rect
                      x={vertical ? 68 : -27}
                      y={vertical ? -22 : -66 - len}
                      width={vertical ? len : 54}
                      height={vertical ? 44 : len}
                      rx="10"
                      fill={`url(#${id}${Number(f)})`}
                      stroke={color}
                      style={{ transition: "all .75s ease" }}
                    />
                  )}
              <g transform={`scale(${size})`}>
                <circle r="52" fill="#071322" stroke={color} strokeOpacity=".44" />
                <circle
                  r="46"
                  fill={`url(#${id}${Number(f)})`}
                  stroke={color}
                  style={{ filter: `drop-shadow(0 0 14px ${color}55)` }}
                />
                <path
                  d={simbolos[o.forma]}
                  stroke="#f1fdff"
                  strokeWidth="2.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                {f && (
                  <circle r="56" fill="none" stroke={color} strokeDasharray="2 9">
                    <animateTransform
                      attributeName="transform"
                      type="rotate"
                      from="0"
                      to="360"
                      dur="18s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
              </g>
              <text
                textAnchor="middle"
                y={80 * size}
                fontSize={Math.min(N <= 3 ? 31 : 24, (N <= 3 ? 420 : 280) / o.nombre.length)}
                fill="white"
                stroke="#071322"
                strokeWidth="6"
                paintOrder="stroke"
              >
                {o.nombre}
              </text>
              {numeric && (
                <text
                  textAnchor={vertical && barras ? "start" : "middle"}
                  x={vertical && barras ? 80 + len : 0}
                  y={barras ? (vertical ? 6 : -82 - len) : 80 * size + 25}
                  fill={color}
                  fontSize={Math.min(N <= 3 ? 28 : 22, 240 / numeric.length)}
                >
                  {numeric}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
