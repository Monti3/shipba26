"use client";
import { MapaVivo } from "./MapaVivo";
import { useEffect, useRef, useState } from "react";
import { esMotor, esCanal, posicionBiela, faseEn, type FotoVisual } from "@/core/dominio/visual";

const titulos = {
  mapa: "Relaciones",
  humano: "Escala humana",
  reducir: "Cambio de escala",
  placa: "La placa",
  tapa: "Encapsulado",
  interior: "Interior del chip",
  cristal: "Red cristalina",
  cabello: "Cabello e hilo",
  hilo: "Hilo conductor",
  superficie: "Superficie",
  capas: "Interconexiones",
  descenso: "Vía de cobre",
  suelo: "Sustrato",
  canal: "Transistor",
  mecanismo: "Biela y pistón",
  trayectorias: "Dos recorridos",
  flujo: "Flujo",
  comparar: "Comparación",
  contenedor: "Interior",
};

function esquema(c: CanvasRenderingContext2D, f: FotoVisual, now: number) {
  const { width: w, height: h } = c.canvas;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = "#050b18";
  c.fillRect(0, 0, w, h);
  const k = Math.min(w / 8, h / 5);
  c.setTransform(k, 0, 0, k, w / 2, h / 2);
  c.lineWidth = 0.08;
  c.strokeStyle = "#fbaf57";
  c.fillStyle = "#60f5ff";
  function punto(x: number, y: number, r: number) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  if (esMotor(f.plano)) {
    c.translate(-1.6, 0);
    const { x, y, piston } = posicionBiela(faseEn(f, now), f.radio);
    c.beginPath();
    c.arc(0, 0, f.radio, 0, 2 * Math.PI);
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(x, -y);
    c.lineTo(piston, 0);
    c.stroke();
    punto(x, -y, 0.14);
    c.fillRect(piston - 0.25, -0.45, 0.5, 0.9);
  } else if (esCanal(f.plano)) {
    const open = f.ciclo ? Math.floor(Math.max(0, now - f.desde) / 1900) % 2 === 0 : f.abierto;
    c.strokeRect(-3, -0.5, 6, 1);
    c.fillRect(-0.15, open ? -1.6 : -0.5, 0.3, 1);
    for (let j = 0; j < 12; j++) {
      const x = ((j * 0.5 + now * 0.001) % 6) - 3;
      if (open || x < -0.25) punto(x, 0, 0.09);
    }
  } else if (["capas", "superficie", "descenso", "placa", "tapa", "interior", "suelo"].includes(f.plano ?? "")) {
    for (let i = 0; i < f.capas; i++) {
      const y = (i - f.capas / 2) * 0.34;
      c.strokeRect(-2.7, y, 5.4, 0.16);
      punto(((now * 0.001 + i) % 5) - 2.5, y, 0.08);
    }
  } else {
    punto(-1.5, 0, 1.32);
    c.fillStyle = "#fbaf57";
    punto(1.5, 0, f.plano === "humano" ? 1.32 : f.plano === "reducir" ? Math.max(0.04, 1.32 / f.factor) : 0.44);
  }
}
type Motor = ReturnType<typeof import("@/core/adaptadores/escena/motor").crearMotor>;
/** `alDibujo` (opcional, solo el ensayo V2): avisa si el mundo corre en 3D o cayó a 2D. */
export function EscenarioVisual(props: { foto: FotoVisual; pausa?: boolean; alDibujo?: (m: "3D" | "2D") => void; secuencial?: boolean }) {
  if (props.foto.plano === "mapa" && props.foto.mapa)
    return <MapaVivo mapa={props.foto.mapa} foto={props.foto} pausa={props.pausa} />;
  return <Mundo {...props} />;
}
function Mundo({
  foto,
  pausa = false,
  alDibujo,
  secuencial = false,
}: {
  foto: FotoVisual;
  pausa?: boolean;
  alDibujo?: (m: "3D" | "2D") => void;
  secuencial?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    fallback = useRef<HTMLCanvasElement>(null);
  const [modo, setModo] = useState<"3D" | "2D" | null>(null);
  useEffect(() => {
    if (modo) alDibujo?.(modo);
  }, [modo, alDibujo]);
  const datos = useRef({ foto, pausa });
  useEffect(() => {
    datos.current = { foto, pausa };
  }, [foto, pausa]);
  useEffect(() => {
    const el = canvas.current!,
      alt = fallback.current!,
      ctx = alt.getContext("2d")!;
    let motor: Motor | undefined,
      cerrado = false,
      raf = 0,
      prev = 0,
      oculto = 0,
      elapsed = 0,
      rev = -1,
      lento = 0;
    let dirty = true;
    let dpr = Math.min(devicePixelRatio, innerWidth < 760 ? 1.25 : 1.5);
    const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const resize = () => {
      dirty = true;
      const w = Math.max(1, el.clientWidth),
        h = Math.max(1, el.clientHeight);
      motor?.resize(w, h, dpr);
      alt.width = w;
      alt.height = h;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    function perder() {
      dirty = true;
      motor?.dispose();
      motor = undefined;
      setModo("2D");
    }
    function frame(t: number) {
      if (cerrado) return;
      raf = requestAnimationFrame(frame);
      const { foto: f, pausa: stop } = datos.current;
      const dt = prev ? t - prev : 0;
      prev = t;
      if (document.hidden || !el.clientWidth || !el.clientHeight) return;
      if ((stop || reducido) && rev === f.rev && !dirty) {
        oculto += dt;
        return;
      }
      dirty = false;
      elapsed += Math.min(dt, 120);
      if (rev !== f.rev) oculto = 0;
      const now = Date.now() - oculto;
      if (motor) {
        try {
          motor.draw(f, now, elapsed, reducido || stop);
        } catch (error) {
          console.error(error);
          perder();
        }
        if (dt > 38 && ++lento > 40 && dpr > 0.8) {
          dpr = Math.max(0.8, dpr * 0.8);
          resize();
          lento = 0;
        }
      }
      if (!motor) esquema(ctx, f, now);
      if (rev !== f.rev) {
        rev = f.rev;
        setModo(motor ? "3D" : "2D");
        el.dataset.frame = String(rev);
        requestAnimationFrame(() => {
          if (!cerrado && datos.current.foto.rev === f.rev && !document.hidden && el.clientWidth)
            performance.mark("lg:frame", {
              detail: { rev: f.rev, epoch: f.epoch, plano: f.plano, motor: motor ? "3D" : "2D" },
            });
        });
      }
    }
    el.addEventListener("webglcontextlost", perder);
    resize();
    import("@/core/adaptadores/escena/motor")
      .then(({ crearMotor }) => {
        if (cerrado) return;
        motor = crearMotor(el, { secuencial });
        resize();
      })
      .catch(() => {
        if (!cerrado) perder();
      })
      .finally(() => {
        if (!cerrado) raf = requestAnimationFrame(frame);
      });
    let drag: number[] | null = null;
    el.onpointerdown = (e) => {
      if (!reducido && e.pointerType === "mouse") drag = [e.clientX, e.clientY];
    };
    el.onpointermove = (e) => {
      if (drag && e.buttons) motor?.orbit((drag[0] - e.clientX) * 0.005, (e.clientY - drag[1]) * 0.003);
    };
    el.onpointerup = () => {
      drag = null;
      motor?.orbit(0, 0);
    };
    return () => {
      cerrado = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      el.removeEventListener("webglcontextlost", perder);
      motor?.dispose();
    };
    // La opción se fija al montar: el ensayo vuelve a montar el host en cada mundo nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const nombre = foto.plano ? titulos[foto.plano] : "";
  const detalle = esCanal(foto.plano)
    ? foto.ciclo
      ? "Apertura y cierre"
      : foto.abierto
        ? "Abierto"
        : "Cerrado"
    : foto.plano === "capas"
      ? foto.capas + " niveles"
      : foto.plano === "reducir"
        ? "÷ " + foto.factor.toLocaleString("es-AR")
        : null;
  return (
    <div
      data-testid="escena-viva"
      data-plano={foto.plano}
      data-motor={modo}
      data-rev={foto.rev}
      className="absolute inset-0 overflow-hidden bg-black"
    >
      <canvas ref={canvas} aria-label={nombre} className="absolute inset-0 h-full w-full" />
      <canvas ref={fallback} aria-hidden className="absolute inset-0 h-full w-full" hidden={modo !== "2D"} />
      <div className="pointer-events-none absolute left-[5%] top-[14%] text-white [text-shadow:0_2px_10px_black]">
        <p className="text-[clamp(18px,3vw,48px)] font-light tracking-tight">{nombre}</p>
        <p className="font-mono text-xs text-cyan-100">{detalle}</p>
      </div>
    </div>
  );
}
