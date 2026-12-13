"use client";

import { useEffect, useState } from "react";
import { documentoSlide, htmlBase, PALETA_ACIDO, precargarFuente } from "@/lib/documento";
import { EJEMPLOS_RICAS } from "@/lib/ejemplos-ricas";
import type { Slide } from "@/lib/lienzo";
import { RICA_SIMULADA } from "@/lib/simulado";

const base = (p: Partial<Slide>): Slide =>
  ({
    id: "x",
    tema: "Producto",
    tipo: "proceso",
    titulo: "",
    idea: "",
    puntos: [],
    dato: null,
    versionBase: 1,
    rica: { estado: "no", html: null, visualIdea: null, intentos: 0, version: 0 },
    racha: 0,
    ampliaciones: 0,
    transcripcion: "",
    creadaEnMs: 0,
    actualizadaEnMs: 0,
    ...p,
  }) as Slide;

const BASES: Slide[] = [
  base({ titulo: "Cómo validamos una idea", idea: "Probamos con usuarios reales antes de escribir una línea de código." }),
  base({
    tipo: "comparacion",
    tema: "Estrategia de crecimiento para equipos chicos y medianos",
    titulo: "Construir una herramienta propia contra comprar una solución que ya existe en el mercado",
    idea: "Para pocos usuarios y necesidades muy específicas conviene construir; cuando el problema es común y el tiempo apremia, comprar casi siempre gana por costo total y velocidad.",
  }),
  base({ tipo: "dato", titulo: "Sin idea", idea: "" }),
];

export function Galeria() {
  const [lista, setLista] = useState(false);
  useEffect(() => {
    precargarFuente().then(() => setLista(true));
  }, []);
  if (!lista) return null;
  const slides = [
    ...BASES.map((s, i) => ({ nombre: `Base · ${s.tipo}`, doc: documentoSlide(htmlBase(s), PALETA_ACIDO, `b${i}`) })),
    ...EJEMPLOS_RICAS.map((e, i) => ({ nombre: `Rica · ${e.nombre}`, doc: documentoSlide(e.html, PALETA_ACIDO, `r${i}`) })),
    { nombre: "Rica · simulada (modo sin IA)", doc: documentoSlide(RICA_SIMULADA, PALETA_ACIDO, "sim") },
  ];
  return (
    <main style={{ background: "#05060A", padding: 32, display: "grid", gap: 40 }}>
      {slides.map((s, i) => (
        <section key={i} data-slide={i}>
          <p style={{ color: "#A3ACBA", font: "13px monospace", marginBottom: 8 }}>{s.nombre}</p>
          <iframe
            title={s.nombre}
            srcDoc={s.doc}
            sandbox="allow-scripts"
            style={{ width: 1280, height: 720, border: "1px solid #1c1f27", borderRadius: 16, display: "block" }}
          />
        </section>
      ))}
    </main>
  );
}
