"use client";

import { useEffect, useRef } from "react";
import { CICLO, CINTA, T_CIERRE, T_DETECTA, T_DIBUJA, T_RICA, type IdeaEnTiempo, type Tono } from "./guion";

/**
 * La cinta: la charla como un instrumento de cuatro pistas que se escriben a la vez.
 * Todo nace en el cabezal «ahora» y se va hacia la izquierda: la voz, el subtítulo,
 * la slide que el motor dibuja mientras la frase sigue y el reel que se corta al cerrar
 * la idea. Es un guion fijo y lo dice. Se pausa fuera de pantalla y con movimiento
 * reducido queda un cuadro quieto.
 */

const C = {
  tinta: "#f3f6f8",
  tinta2: "#a3acba",
  tinta3: "#6b7484",
  linea: "rgba(255,255,255,0.12)",
  borde: "rgba(255,255,255,0.3)",
  noche: "#05060a",
  noche2: "#0b0d14",
  lima: "#d4ff3a",
  menta: "#2effb0",
};
const TONO: Record<Tono, string> = { tinta: C.tinta, lima: C.lima, menta: C.menta, tenue: C.tinta3 };

const ruido = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const mod = (a: number, n: number) => ((a % n) + n) % n;
const reloj = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Qué tan fuerte suena la voz en un segundo del ciclo (0 = silencio). */
function volumen(tl: number) {
  for (const idea of CINTA) {
    const r = tl - idea.t0;
    if (r < 0 || r > idea.dur) continue;
    for (const p of idea.palabras) if (r >= p.ini && r <= p.fin) return 1;
    return 0.22;
  }
  return 0.05;
}

function rectRedondo(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

type Medidas = { W: number; H: number; sans: string; mono: string };

function dibujar(ctx: CanvasRenderingContext2D, t: number, { W, H, sans, mono }: Medidas) {
  const chico = W < 768;
  const V = chico ? 52 : 92; // píxeles de cinta por segundo (en celular más lento: entra slide y texto)
  const margen = chico ? 0 : Math.max(40, (W - 1360) / 2); // alinea con la columna de la página
  const canal = chico ? 0 : margen + 104; // ancho de la columna de rótulos
  const cabezal = Math.round(chico ? W - 44 : W - margen - 150);
  const xDe = (seg: number) => cabezal - (t - seg) * V;

  // Filas
  const yRegla = 26;
  const hVoz = Math.round((H - yRegla) * 0.17);
  const hSub = Math.round((H - yRegla) * (chico ? 0.15 : 0.115));
  const hReel = Math.round((H - yRegla) * 0.2);
  const yVoz = yRegla;
  const ySub = yVoz + hVoz;
  const yTab = ySub + hSub;
  const yReel = H - hReel;
  const hTab = yReel - yTab;

  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.textBaseline = "alphabetic";

  // Regla: un tic por segundo, también del lado que todavía no pasó.
  const s0 = Math.floor(t - (cabezal - canal) / V);
  const s1 = Math.ceil(t + (W - cabezal) / V);
  ctx.font = `400 10px ${mono}`;
  for (let s = s0; s <= s1; s++) {
    const x = Math.round(xDe(s)) + 0.5;
    if (x < canal) continue;
    const cada5 = mod(s, 5) === 0;
    ctx.strokeStyle = s > t ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, yRegla - (cada5 ? 9 : 4));
    ctx.lineTo(x, yRegla);
    ctx.stroke();
    if (cada5 && s <= t && x > canal + 8 && x < cabezal - 56) {
      ctx.fillStyle = C.tinta3;
      ctx.fillText(reloj(mod(s, CICLO)), x + 5, yRegla - 9);
    }
  }

  // Renglones
  ctx.strokeStyle = C.linea;
  ctx.lineWidth = 1;
  for (const y of [yRegla, ySub, yTab, yReel]) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  // ---- Lo impreso: solo existe a la izquierda del cabezal ----
  ctx.save();
  ctx.beginPath();
  ctx.rect(canal, yRegla, cabezal - canal, H - yRegla);
  ctx.clip();

  // Voz
  const paso = 4;
  const cVoz = yVoz + hVoz / 2;
  const ampMax = hVoz / 2 - (chico ? 8 : 10);
  const n1 = Math.floor((t * V) / paso);
  const n0 = n1 - Math.ceil((cabezal - canal) / paso) - 1;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = C.tinta2;
  ctx.beginPath();
  for (let n = n0; n <= n1; n++) {
    const seg = (n * paso) / V;
    const v = volumen(mod(seg, CICLO));
    const a = Math.max(1, ampMax * v * (v > 0.5 ? 0.3 + 0.7 * ruido(n) * (0.65 + 0.35 * Math.sin(seg * 21)) : 0.4 + 0.6 * ruido(n)));
    const x = xDe(seg);
    ctx.moveTo(x, cVoz - a);
    ctx.lineTo(x, cVoz + a);
  }
  ctx.stroke();

  const k1 = Math.floor(t / CICLO);
  const k0 = Math.floor((t - (cabezal - canal) / V - 12) / CICLO);
  const fSub = chico ? 13 : 15;
  const baseSub = chico ? ySub + hSub - 12 : ySub + hSub / 2 + fSub * 0.36;

  for (let k = k0; k <= k1; k++) {
    CINTA.forEach((idea, i) => {
      const T = k * CICLO + idea.t0;
      if (T > t) return;
      const r = t - T; // segundos desde que empezó la idea

      // Subtítulo
      ctx.font = `300 ${fSub}px ${sans}`;
      ctx.fillStyle = C.tinta;
      for (const p of idea.palabras) {
        if (p.ini > r) break;
        const x = xDe(T + p.ini);
        ctx.fillText(p.txt, x, baseSub);
        if (r < p.fin + 0.08) {
          // la palabra que se está diciendo
          ctx.fillStyle = C.lima;
          ctx.fillRect(x, baseSub + 6, Math.min(ctx.measureText(p.txt).width, cabezal - x), 2);
          ctx.fillStyle = C.tinta;
        }
      }

      pistaTablero(ctx, idea, r, xDe(T + T_DETECTA), xDe(T + idea.dur + T_CIERRE), { yTab, hTab, chico, sans, mono, cabezal });
      pistaReels(ctx, idea, i, r, xDe(T), xDe(T + idea.dur + T_CIERRE), { yReel, hReel, mono, cabezal });
    });
  }
  ctx.restore();

  // Cabezal
  ctx.strokeStyle = C.tinta;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cabezal + 0.5, 14);
  ctx.lineTo(cabezal + 0.5, H);
  ctx.stroke();
  ctx.fillStyle = C.tinta;
  ctx.font = `400 10px ${mono}`;
  ctx.fillText("AHORA", cabezal + 7, 16);

  // Rótulos de pista
  ctx.font = `400 ${chico ? 9.5 : 10.5}px ${mono}`;
  const rotulos: [string, number][] = [
    ["VOZ", yVoz],
    ["SUBTÍTULO", ySub],
    ["TABLERO", yTab],
    ["REELS", yReel],
  ];
  if (chico) {
    for (const [txt, y] of rotulos) {
      const w = ctx.measureText(txt).width + 6;
      ctx.fillStyle = C.noche;
      ctx.fillRect(0, y + 1, 16 + w + 6, 15);
      ctx.fillStyle = C.tinta3;
      ctx.fillText(txt, 16, y + 12);
    }
  } else {
    ctx.fillStyle = C.tinta3;
    for (const [txt, y] of rotulos) ctx.fillText(txt, margen, y + 22);
  }
}

function pistaTablero(
  ctx: CanvasRenderingContext2D,
  idea: IdeaEnTiempo,
  r: number,
  x0: number,
  x1: number,
  m: { yTab: number; hTab: number; chico: boolean; sans: string; mono: string; cabezal: number },
) {
  if (r < T_DETECTA) return;
  // Alto fijo (la miniatura no crece con la pantalla) y centrado en la pista; en el
  // celular baja un poco para dejarle lugar al rótulo.
  const arriba = m.chico ? 22 : 16;
  const h = Math.min(m.hTab - arriba - 12, m.chico ? 122 : 160);
  const y = m.chico ? m.yTab + arriba : m.yTab + Math.round((m.hTab - h) / 2);
  const lista = r >= idea.dur + T_RICA;
  const dibujando = r >= T_DETECTA + T_DIBUJA;

  // El bloque de la idea: punteado mientras se genera, firme cuando la slide rica está.
  ctx.lineWidth = 1;
  ctx.strokeStyle = lista ? C.borde : C.tinta2;
  ctx.setLineDash(lista ? [] : [3, 5]);
  rectRedondo(ctx, x0 + 0.5, y + 0.5, x1 - x0, h, 14);
  ctx.stroke();
  ctx.setLineDash([]);

  // Miniatura 16:9
  const pad = m.chico ? 10 : 14;
  const th = h - pad * 2;
  const tw = (th * 16) / 9;
  const tx = x0 + pad;
  const ty = y + pad;
  ctx.fillStyle = C.noche2;
  rectRedondo(ctx, tx, ty, tw, th, 8);
  ctx.fill();
  ctx.strokeStyle = C.linea;
  ctx.stroke();

  const avance = lista ? 1 : dibujando ? (r - T_DETECTA - T_DIBUJA) / (idea.dur + T_RICA - T_DETECTA - T_DIBUJA) : 0;

  // Slide base: renglones de texto que ceden cuando llega el dibujo.
  if (avance < 0.35) {
    ctx.fillStyle = `rgba(107,116,132,${0.7 * (1 - avance / 0.35)})`;
    const u = th / 9;
    ctx.fillRect(tx + u * 1.4, ty + u * 2.2, tw * 0.42, 2);
    ctx.fillRect(tx + u * 1.4, ty + u * 4.2, tw * 0.62, 1.5);
    ctx.fillRect(tx + u * 1.4, ty + u * 5.4, tw * 0.5, 1.5);
    ctx.fillRect(tx + u * 1.4, ty + u * 6.6, tw * 0.56, 1.5);
  }

  // Slide rica: los trazos aparecen en el orden en que «llega» el código.
  if (avance > 0) {
    const e = tw / 160;
    let resto = idea.largoTrazos * Math.min(1, avance);
    ctx.lineWidth = 1.5;
    for (const z of idea.trazos) {
      if (resto <= 0) break;
      ctx.strokeStyle = TONO[z.tono];
      ctx.setLineDash(z.punteado ? [2, 4] : []);
      ctx.beginPath();
      ctx.moveTo(tx + z.pts[0][0] * e, ty + z.pts[0][1] * e);
      for (let j = 1; j < z.pts.length && resto > 0; j++) {
        const [ax, ay] = z.pts[j - 1];
        const [bx, by] = z.pts[j];
        const d = Math.hypot(bx - ax, by - ay);
        const f = d > resto ? resto / d : 1;
        ctx.lineTo(tx + (ax + (bx - ax) * f) * e, ty + (ay + (by - ay) * f) * e);
        resto -= d;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Texto de la slide
  const cx = tx + tw + (m.chico ? 14 : 22);
  const estado = lista ? "Rica" : dibujando ? "Generando" : "Base";
  ctx.font = `400 ${m.chico ? 9.5 : 10.5}px ${m.mono}`;
  ctx.fillStyle = lista ? C.tinta2 : C.tinta3;
  ctx.fillText(`${idea.tipo} · ${estado}`.toUpperCase(), cx, ty + (m.chico ? 12 : 14));
  ctx.font = `300 ${m.chico ? 19 : 24}px ${m.sans}`;
  ctx.fillStyle = C.tinta;
  ctx.fillText(idea.titulo, cx, ty + (m.chico ? 40 : 50));
  if (th > 86) {
    ctx.font = `300 ${m.chico ? 12.5 : 14}px ${m.sans}`;
    ctx.fillStyle = C.tinta2;
    idea.resumen.forEach((linea, j) => ctx.fillText(linea, cx, ty + (m.chico ? 62 : 78) + j * (m.chico ? 17 : 20)));
  }
}

function pistaReels(
  ctx: CanvasRenderingContext2D,
  idea: IdeaEnTiempo,
  i: number,
  r: number,
  x0: number,
  x1: number,
  m: { yReel: number; hReel: number; mono: string; cabezal: number },
) {
  const cerrado = r >= idea.dur + T_CIERRE;
  const yL = m.yReel + m.hReel - Math.round(m.hReel * 0.3);
  const fin = Math.min(x1, m.cabezal);
  ctx.strokeStyle = cerrado ? C.tinta2 : C.tinta3;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, yL - 7);
  ctx.lineTo(x0 + 0.5, yL + 7);
  ctx.moveTo(x0, yL + 0.5);
  ctx.lineTo(fin, yL + 0.5);
  if (cerrado) {
    ctx.moveTo(x1 - 0.5, yL - 7);
    ctx.lineTo(x1 - 0.5, yL + 7);
  }
  ctx.stroke();

  ctx.font = `400 10.5px ${m.mono}`;
  const yT = yL - 16;
  if (!cerrado) {
    ctx.fillStyle = C.tinta3;
    ctx.fillText("GRABANDO", x0 + 1, yT);
    return;
  }
  // Marco vertical del reel + su rótulo, contra el corte: aparece justo cuando se cierra la idea.
  const nombre = `REEL ${String(i + 1).padStart(2, "0")}`;
  const dur = `· ${reloj(idea.dur + T_CIERRE)}`;
  const wN = ctx.measureText(nombre).width;
  const wD = ctx.measureText(dur).width;
  const fh = Math.min(26, yL - m.yReel - 20);
  const fw = (fh * 9) / 16;
  const xT = x1 - 10 - wD - 8 - wN;
  ctx.strokeStyle = C.tinta;
  rectRedondo(ctx, xT - 10 - fw + 0.5, yT - fh + 4.5, fw, fh, 3);
  ctx.stroke();
  ctx.fillStyle = C.tinta;
  ctx.fillText(nombre, xT, yT);
  ctx.fillStyle = C.tinta3;
  ctx.fillText(dur, xT + wN + 8, yT);
}

/** Cuadro quieto para movimiento reducido: una idea cerrada y la siguiente a medio dibujar. */
const T_QUIETO = CICLO + CINTA[1].t0 + CINTA[1].dur * 0.82;

export function Cinta({ className = "" }: { className?: string }) {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = lienzo.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;

    const css = getComputedStyle(document.documentElement);
    const medidas: Medidas = {
      W: 0,
      H: 0,
      sans: getComputedStyle(el).fontFamily,
      mono: css.getPropertyValue("--font-martian").trim() || "ui-monospace, monospace",
    };
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    let t = quieto.matches ? T_QUIETO : CICLO + 7;
    let antes = 0;
    let cuadro = 0;
    let aLaVista = false;

    const pintar = () => dibujar(ctx, t, medidas);
    const medir = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      medidas.W = el.clientWidth;
      medidas.H = el.clientHeight;
      el.width = Math.round(medidas.W * dpr);
      el.height = Math.round(medidas.H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pintar();
    };

    const tic = (ahora: number) => {
      t += Math.min(0.1, (ahora - antes) / 1000);
      antes = ahora;
      pintar();
      cuadro = requestAnimationFrame(tic);
    };
    const frenar = () => {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
    };
    const decidir = () => {
      const correr = aLaVista && !document.hidden && !quieto.matches;
      if (correr && !cuadro) {
        antes = performance.now();
        cuadro = requestAnimationFrame(tic);
      } else if (!correr && cuadro) frenar();
      if (quieto.matches) {
        t = T_QUIETO;
        pintar();
      }
    };

    const tamano = new ResizeObserver(medir);
    tamano.observe(el);
    const vista = new IntersectionObserver(([e]) => {
      aLaVista = e.isIntersecting;
      decidir();
    });
    vista.observe(el);
    document.addEventListener("visibilitychange", decidir);
    quieto.addEventListener("change", decidir);
    void document.fonts.ready.then(pintar);

    return () => {
      frenar();
      tamano.disconnect();
      vista.disconnect();
      document.removeEventListener("visibilitychange", decidir);
      quieto.removeEventListener("change", decidir);
    };
  }, []);

  return (
    <figure className={`relative ${className}`}>
      <canvas ref={lienzo} aria-hidden className="block h-full w-full" />
      <figcaption className="sr-only">
        Demostración guionada, no es una charla real. Una cinta con cuatro pistas que avanzan juntas: la voz de quien habla, el
        subtítulo palabra por palabra, la slide que el motor dibuja mientras la frase sigue y el reel que se corta cuando la
        idea se cierra. El ejemplo es una charla sobre por qué vuela un avión.
      </figcaption>
    </figure>
  );
}
