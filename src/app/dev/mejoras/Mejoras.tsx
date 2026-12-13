"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { OndaVoz } from "@/components/estudio/OndaVoz";
import { documentoSlide, htmlBase, PALETA_ACIDO, precargarFuente } from "@/lib/documento";
import { aplicarLectura, lienzoVacio, type Slide } from "@/lib/lienzo";
import { lectura } from "@/core/pruebas/fabricas";
import { RICA_PROCESO } from "@/lib/ejemplos-ricas";
import { Cierre } from "@/components/estudio/Cierre";

function slidesDeEjemplo(): Slide[] {
  let e = lienzoVacio();
  const ls = [
    { titulo: "Qué son las integrales dobles y triples", tipo: "concepto", puntos: ["Simple: área", "Doble: volumen", "Triple: masa"] },
    { titulo: "Integral doble como suma de columnas", tipo: "proceso", puntos: ["Grilla", "Columnas", "Sumar"] },
    { titulo: "Integral triple como suma de volúmenes", tipo: "mecanismo", puntos: ["Cubitos", "Densidad", "Masa"] },
    { titulo: "Cierre de la charla", tipo: "comparacion", puntos: ["Área", "Volumen", "Masa"] },
  ] as const;
  ls.forEach((l, i) => {
    e = aplicarLectura(e, lectura({ accion: "nueva", tema: "Cálculo", tipo: l.tipo, titulo: l.titulo, idea: "", puntos: [...l.puntos], confianza: 0.5 }), i * 1000, "").estado;
  });
  const s = e.orden.map((id) => e.slides[id]);
  s[1] = { ...s[1], rica: { ...s[1].rica, estado: "lista", html: RICA_PROCESO, version: 1 } };
  return s;
}

const s = (id: string, tipo: string, titulo: string, puntos: string[], dato: Slide["dato"] = null) =>
  ({ id, tema: "Demo", tipo, titulo, idea: "", puntos, dato, versionBase: 1, rica: { estado: "no" } }) as unknown as Slide;

const SLIDES = [
  s("s1", "proceso", "Cómo nace una slide", ["Escuchar", "Entender", "Dibujar", "Publicar"]),
  s("s2", "proceso", "El ciclo de una charla", ["Preparar", "Hablar", "Cortar", "Compartir"]),
  s("s4", "concepto", "Qué hace LiveGuide", ["Slides en vivo", "Reels automáticos", "Charla publicada"]),
  s("s3", "concepto", "Tres capas del motor", ["Voz", "Ideas", "Escena"]),
  s("s5", "comparacion", "Antes y ahora", ["Slides fijas", "Slides vivas", "Horas de armado", "Cero armado"]),
  s("s6", "dato", "El público se pierde", [], { valor: "40%", etiqueta: "deja de prestar atención" }),
  s("s7", "mecanismo", "Cómo escucha", ["Micrófono", "Transcripción", "Lectura de ideas"]),
  s("s9", "concepto", "Lo que importa", ["Claridad", "Ritmo", "Memoria"]),
];

export function Mejoras() {
  const [fuente, setFuente] = useState(false);
  useEffect(() => void precargarFuente().then(() => setFuente(true)), []);
  const an = useRef<AnalyserNode | null>(null);
  const leer = useCallback(() => an.current, []);
  const [final, setFinal] = useState("");
  const [parcial, setParcial] = useState("");
  const vista = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(location.search).get("v") ?? "bocetos",
    () => null,
  );

  useEffect(() => {
    if (vista !== "onda") return;
    const ctx = new AudioContext();
    const a = ctx.createAnalyser();
    a.fftSize = 512;
    const g = ctx.createGain();
    g.gain.value = 0.8;
    [180, 320, 560, 900, 1500].forEach((f) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.type = "sawtooth";
      o.connect(g);
      o.start();
    });
    g.connect(a);
    an.current = a;
    void ctx.resume();
    const frase = "Hoy les quiero contar cómo una charla puede armar sus propias slides mientras hablo".split(" ");
    let i = 0;
    const t = setInterval(() => {
      i++;
      if (i <= 9) setParcial(frase.slice(0, i).join(" "));
      else if (i === 10) {
        setFinal(frase.slice(0, 9).join(" ") + ".");
        setParcial(frase.slice(9, 11).join(" "));
      } else setParcial(frase.slice(9, Math.min(frase.length, i + 1)).join(" "));
    }, 260);
    return () => clearInterval(t);
  }, [vista]);

  if (vista === "cierre")
    return fuente ? (
      <div className="relative h-screen w-screen bg-black text-tinta">
        <Cierre
          segundos={144}
          temas={slidesDeEjemplo().map((x) => ({ id: x.id, titulo: x.titulo, rica: x.rica.estado === "lista" }))}
          slides={slidesDeEjemplo()}
          paleta={PALETA_ACIDO}
          reels={[]}
          subidas={{}}
          cortandoUltimo={false}
          cuenta="anonima"
          guardado={{ fase: "inactivo", charlaId: null, pendientes: 0, error: null } as never}
          alNueva={() => {}}
          alVerTablero={() => {}}
        />
      </div>
    ) : null;
  if (vista === "onda")
    return (
      <div className="relative h-screen w-screen bg-black text-tinta">
        <OndaVoz leer={leer} final={final} parcial={parcial} compacto={false} apagado={false} />
      </div>
    );
  if (!vista) return null;
  return (
    <div className="grid grid-cols-2 gap-4 bg-black p-4">
      {fuente &&
        SLIDES.map((sl) => (
          <div key={sl.id} className="relative overflow-hidden rounded-xl border border-white/10" style={{ width: 640, height: 360 }}>
            <iframe
              title={sl.titulo}
              srcDoc={documentoSlide(htmlBase(sl), PALETA_ACIDO, sl.id)}
              sandbox="allow-scripts"
              className="border-0"
              style={{ width: 1280, height: 720, transform: "scale(.5)", transformOrigin: "top left" }}
            />
          </div>
        ))}
    </div>
  );
}
