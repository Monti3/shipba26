"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Generado } from "@/design/icons";
import { aVec, girar, puntoArco, puntosDeTierra, type V3 } from "./globo";

/**
 * Demostración guionada del tablero: un subtítulo en una línea (la palabra actual
 * subrayada en lima) y arriba la escena que el motor «genera» con esa idea.
 * Es un guion fijo y lo dice; nada acá se presenta como en vivo.
 */

const CIUDADES = {
  ba: { n: "Buenos Aires", p: aVec(-34.6, -58.4) },
  fortaleza: { n: "Fortaleza", p: aVec(-3.7, -38.5) },
  sines: { n: "Sines", p: aVec(37.95, -8.87) },
  ny: { n: "Nueva York", p: aVec(40.7, -74) },
  londres: { n: "Londres", p: aVec(51.5, -0.1) },
  miami: { n: "Miami", p: aVec(25.8, -80.2) },
  lagos: { n: "Lagos", p: aVec(6.5, 3.4) },
  cabo: { n: "Ciudad del Cabo", p: aVec(-33.9, 18.4) },
  marsella: { n: "Marsella", p: aVec(43.3, 5.4) },
  mumbai: { n: "Bombay", p: aVec(19, 72.8) },
  singapur: { n: "Singapur", p: aVec(1.35, 103.8) },
  tokio: { n: "Tokio", p: aVec(35.7, 139.7) },
  la: { n: "Los Ángeles", p: aVec(34, -118) },
} satisfies Record<string, { n: string; p: V3 }>;
type Ciudad = keyof typeof CIUDADES;

const RED: [Ciudad, Ciudad][] = [
  ["ny", "londres"],
  ["miami", "fortaleza"],
  ["lagos", "cabo"],
  ["marsella", "mumbai"],
  ["mumbai", "singapur"],
  ["singapur", "tokio"],
  ["la", "tokio"],
  ["londres", "lagos"],
  ["ny", "miami"],
];
const RUTA: [Ciudad, Ciudad][] = [
  ["ba", "fortaleza"],
  ["fortaleza", "sines"],
];

const FRASES = [
  "Internet no viaja por el aire: cruza el océano por cables en el fondo del mar.",
  "Desde Buenos Aires, la señal sube hasta Fortaleza y cruza el Atlántico hasta Portugal.",
  "Cada arco es un cable; cada punto, una ciudad que se conecta con el mundo.",
];
const MS_PALABRA = 290;
const MS_PAUSA = 2200;

const MQ = "(prefers-reduced-motion: reduce)";
const suscribirMQ = (cb: () => void) => {
  const m = window.matchMedia(MQ);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

const LIMA = "212,255,58";
const MENTA = "46,255,176";
const CIAN = "0,178,255";

export function TableroDemo({ className = "" }: { className?: string }) {
  const quieto = useSyncExternalStore(suscribirMQ, () => window.matchMedia(MQ).matches, () => false);
  const [frase, setFrase] = useState(0);
  const [paso, setPaso] = useState(0);
  const palabras = FRASES[quieto ? 1 : frase].split(" ");
  const n = quieto ? palabras.length : paso;

  // Lo que lee el lienzo en cada cuadro, sin re-render.
  const guion = useRef({ frase: 0, avance: 0 });
  useEffect(() => {
    guion.current = { frase: quieto ? 1 : frase, avance: n / palabras.length };
  }, [quieto, frase, n, palabras.length]);

  useEffect(() => {
    if (quieto) return;
    const id = setTimeout(
      () => {
        if (paso < palabras.length) setPaso(paso + 1);
        else {
          setFrase((frase + 1) % FRASES.length);
          setPaso(0);
        }
      },
      paso < palabras.length ? MS_PALABRA : MS_PAUSA,
    );
    return () => clearTimeout(id);
  }, [paso, frase, palabras.length, quieto]);

  /* ---------------- escena ---------------- */
  const lienzo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = lienzo.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const tierra = puntosDeTierra(16000);
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-martian").trim() || "monospace";
    let w = 0;
    let h = 0;
    let dpr = 1;
    const medir = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    };
    medir();

    // Cámara con inercia: gira sola y se acomoda sobre el Atlántico cuando se habla de la ruta.
    let camLon = -20;
    let camLat = 12;
    let girando = 0;
    let previo = performance.now();
    // Avance dibujado de cada capa, suavizado hacia el del guion.
    const capa = { red: 0, ruta: 0, pulso: 0 };

    const cuadro = (ahora: number) => {
      const dt = Math.min(64, ahora - previo) / 1000;
      previo = ahora;
      const g = guion.current;
      const meta = {
        red: g.frase === 0 ? g.avance : 1,
        ruta: g.frase === 0 ? 0 : g.frase === 1 ? g.avance : 1,
        pulso: g.frase === 2 ? 1 : 0,
      };
      // Al volver a empezar, las capas se apagan rápido en vez de retroceder dibujando.
      if (g.frase === 0 && capa.ruta > 0) capa.ruta = Math.max(0, capa.ruta - dt * 2.5);
      const k = 1 - Math.exp(-dt * 5);
      capa.red += (meta.red - capa.red) * (meta.red < capa.red ? 1 : k);
      if (g.frase !== 0) capa.ruta += (meta.ruta - capa.ruta) * k;
      capa.pulso += (meta.pulso - capa.pulso) * k;

      if (g.frase === 1) {
        camLon += (-36 - camLon) * (1 - Math.exp(-dt * 1.6));
        camLat += (8 - camLat) * (1 - Math.exp(-dt * 1.6));
        girando = 0;
      } else {
        girando = Math.min(1, girando + dt * 0.5);
        camLon += dt * 7 * girando;
        camLat += (14 - camLat) * (1 - Math.exp(-dt));
      }
      if (camLon > 180) camLon -= 360;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(w * 0.4, h * 0.4);
      const cx = w / 2;
      const cy = h * 0.52;
      const pr = (v: V3) => {
        const r = girar(v, camLon, camLat);
        return { x: cx + r[0] * R, y: cy - r[1] * R, z: r[2] };
      };

      // Borde del planeta: una línea, sin relleno degradado.
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.10)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tierras.
      const tam = Math.max(1.2, R / 150);
      for (const p of tierra) {
        const q = pr(p);
        if (q.z <= 0) continue;
        ctx.fillStyle = `rgba(243,246,248,${0.1 + q.z * 0.55})`;
        ctx.fillRect(q.x - tam / 2, q.y - tam / 2, tam, tam);
      }

      const arco = (a: V3, b: V3, avance: number, color: string, ancho: number, alfa: number) => {
        if (avance <= 0.001) return;
        const pasos = 64;
        const fin = Math.max(1, Math.round(pasos * avance));
        let ant: ReturnType<typeof pr> | null = null;
        ctx.lineWidth = ancho;
        ctx.lineCap = "round";
        for (let i = 0; i <= fin; i++) {
          const q = pr(puntoArco(a, b, Math.min(avance, i / pasos)));
          const r = Math.hypot(q.x - cx, q.y - cy);
          const visible = q.z > 0 || r > R;
          if (ant && visible) {
            ctx.strokeStyle = `rgba(${color},${alfa})`;
            ctx.beginPath();
            ctx.moveTo(ant.x, ant.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
          ant = visible ? q : null;
        }
        if (avance < 1 && ant) {
          ctx.fillStyle = `rgba(${color},1)`;
          ctx.beginPath();
          ctx.arc(ant.x, ant.y, ancho + 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const tramo = (avance: number, i: number, total: number) => Math.min(1, Math.max(0, avance * total - i));

      RED.forEach(([a, b], i) =>
        arco(CIUDADES[a].p, CIUDADES[b].p, tramo(capa.red, i, RED.length), i % 2 ? CIAN : MENTA, 1.25, 0.75 - capa.ruta * 0.35),
      );
      RUTA.forEach(([a, b], i) => arco(CIUDADES[a].p, CIUDADES[b].p, tramo(capa.ruta, i, RUTA.length), LIMA, 2.25, 1));

      // Ciudades.
      const t = ahora / 1000;
      const enRuta = new Set<Ciudad>(["ba", "fortaleza", "sines"]);
      (Object.keys(CIUDADES) as Ciudad[]).forEach((c, i) => {
        const q = pr(CIUDADES[c].p);
        if (q.z <= 0.05) return;
        const ruta = enRuta.has(c);
        const encendida = ruta ? capa.ruta > (c === "ba" ? 0 : c === "fortaleza" ? 0.45 : 0.95) : capa.red > 0.1;
        if (!encendida) return;
        const color = ruta && capa.ruta > 0.01 ? LIMA : "243,246,248";
        ctx.fillStyle = `rgba(${color},${0.5 + q.z * 0.5})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, ruta ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (capa.pulso > 0.02) {
          const fase = (t * 0.7 + i * 0.13) % 1;
          ctx.strokeStyle = `rgba(${color},${(1 - fase) * 0.6 * capa.pulso})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(q.x, q.y, 3 + fase * 16, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (ruta && capa.ruta > 0.01) {
          ctx.font = `400 ${Math.max(10, Math.round(R / 26))}px ${mono}`;
          ctx.fillStyle = `rgba(243,246,248,${0.9 * Math.min(1, capa.ruta * 3)})`;
          const etiqueta = CIUDADES[c].n.toUpperCase();
          const izq = c === "sines";
          ctx.textAlign = izq ? "left" : "right";
          ctx.fillText(etiqueta, q.x + (izq ? 10 : -10), q.y + 4);
        }
      });
    };

    let raf = 0;
    let visible = true;
    const bucle = (ms: number) => {
      if (visible) cuadro(ms);
      raf = requestAnimationFrame(bucle);
    };
    if (quieto) {
      capa.red = 1;
      capa.ruta = 1;
      camLon = -36;
      camLat = 8;
      cuadro(performance.now());
    } else raf = requestAnimationFrame(bucle);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);
    const ro = new ResizeObserver(() => {
      medir();
      if (quieto) cuadro(performance.now());
    });
    ro.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [quieto]);

  /* ---------------- subtítulo en una línea ---------------- */
  const caja = useRef<HTMLDivElement>(null);
  const linea = useRef<HTMLParagraphElement>(null);
  const [corrimiento, setCorrimiento] = useState(0);
  useLayoutEffect(() => {
    const c = caja.current;
    const l = linea.current;
    if (!c || !l) return;
    const ultima = l.querySelector<HTMLElement>("[data-actual]");
    const borde = ultima ? ultima.offsetLeft + ultima.offsetWidth : 0;
    setCorrimiento(Math.max(0, borde - c.clientWidth + 8));
  }, [n, frase]);

  return (
    <figure className={`relative flex flex-col overflow-hidden rounded-[28px] border border-linea bg-noche-2 ${className}`}>
      <figcaption className="absolute top-5 left-5 z-10 flex items-center gap-2 text-tinta-2 md:top-6 md:left-7">
        <Generado size={16} className="text-menta" />
        <span className="dato">Demostración guionada</span>
      </figcaption>
      <p className="absolute top-5 right-5 z-10 hidden text-right text-[15px] leading-snug text-tinta-2 md:top-6 md:right-7 md:block">
        Internet viaja bajo el mar
      </p>

      <canvas ref={lienzo} aria-hidden className="min-h-0 w-full flex-1" />

      <div className="border-t border-linea px-5 pt-4 pb-5 md:px-7 md:pt-5 md:pb-6">
        <p className="dato mb-2 text-tinta-3">Subtítulo</p>
        <div ref={caja} className={`overflow-hidden ${corrimiento ? "[mask-image:linear-gradient(90deg,transparent,black_40px)]" : ""}`}>
          <p
            ref={linea}
            aria-hidden
            className="text-[clamp(18px,1.9vw,28px)] leading-[1.5] font-light whitespace-nowrap tracking-[-0.01em] transition-transform duration-300 ease-salida"
            style={{ transform: `translateX(${-corrimiento}px)` }}
          >
            {palabras.map((p, i) => (
              <span
                key={`${frase}-${i}`}
                data-actual={i === n - 1 ? "" : undefined}
                className={`transition-opacity duration-200 ${i < n ? "opacity-100" : "opacity-0"} ${
                  i === n - 1 && n < palabras.length ? "underline decoration-lima decoration-2 underline-offset-[6px]" : ""
                }`}
              >
                {p}{" "}
              </span>
            ))}
          </p>
        </div>
        <p className="sr-only">Ejemplo: mientras alguien explica cómo viaja internet por cables submarinos, el tablero dibuja un globo con las rutas.</p>
      </div>
    </figure>
  );
}
