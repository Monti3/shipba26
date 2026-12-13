"use client";

/**
 * Banco de pruebas del carril rápido (/rapido): simula el habla palabra por
 * palabra (parcial que crece y se confirma al cerrar la oración) o usa el
 * reconocimiento de voz del navegador (es-AR, con parciales).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CarrilRapido } from "./CarrilRapido";

const FRASES: { id: string; nombre: string; texto: string }[] = [
  { id: "facundo", nombre: "Facundo · países", texto: "Soy Facundo, trabajé en Francia, Corea y Estados Unidos." },
  {
    id: "corazon",
    nombre: "Corazón · cifras",
    texto: "El corazón late cien mil veces por día, bombea 7.000 litros de sangre y pesa unos 300 gramos.",
  },
  {
    id: "pasos",
    nombre: "Pasos · proceso",
    texto:
      "Primero se toma una vena de la pierna, después se conecta a la aorta, luego se cose más allá de la obstrucción y por último se controla el flujo.",
  },
  {
    id: "historia",
    nombre: "Años · historia",
    texto: "La empresa nació en 2015, en 2018 lanzamos la app, en 2021 abrimos la oficina y en 2024 salimos a bolsa.",
  },
  {
    id: "pitch",
    nombre: "Pitch · plata y %",
    texto: "Facturamos casi 2,5 millones de dólares, el 35% viene de afuera y el 62 por ciento de los clientes vuelve.",
  },
  {
    id: "gira",
    nombre: "Gira · ciudades",
    texto: "La gira arranca en Buenos Aires, sigue en Ciudad de México, Madrid y termina en Tokio.",
  },
];

type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

export function PaginaRapido() {
  const [final, setFinal] = useState("");
  const [parcial, setParcial] = useState("");
  const [marca, setMarca] = useState<number | undefined>(undefined);
  const [ritmo, setRitmo] = useState(320);
  const [hablando, setHablando] = useState<string | null>(null);
  const [mic, setMic] = useState(false);
  const [aviso, setAviso] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rec = useRef<Reconocedor | null>(null);
  const micActivo = useRef(false);

  const parar = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHablando(null);
  }, []);

  const decir = useCallback(
    (id: string, texto: string) => {
      parar();
      setHablando(id);
      const palabras = texto.split(/\s+/);
      let i = 0;
      let cola = "";
      const paso = () => {
        const w = palabras[i++];
        cola = cola ? `${cola} ${w}` : w;
        const t = performance.now();
        if (/[.!?]$/.test(w)) {
          const cerrado = cola;
          cola = "";
          setFinal((f) => (f ? `${f} ${cerrado}` : cerrado));
          setParcial("");
        } else {
          setParcial(cola);
        }
        setMarca(t);
        if (i < palabras.length) timer.current = setTimeout(paso, ritmo);
        else setHablando(null);
      };
      paso();
    },
    [parar, ritmo],
  );

  const limpiar = () => {
    parar();
    setFinal("");
    setParcial("");
    setMarca(undefined);
  };

  const alternarMic = () => {
    if (mic) {
      micActivo.current = false;
      rec.current?.stop();
      setMic(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setAviso("Este navegador no tiene reconocimiento de voz. Probá en Chrome.");
      return;
    }
    parar();
    const r = new Ctor();
    r.lang = "es-AR";
    r.continuous = true;
    r.interimResults = true;
    // El reconocedor reinicia los resultados en cada sesión: acumulamos lo confirmado.
    let base = final;
    r.onresult = (e) => {
      const t = performance.now();
      let fin = "";
      let par = "";
      for (let k = 0; k < e.results.length; k++) {
        const res = e.results[k];
        if (res.isFinal) fin += res[0].transcript;
        else par += res[0].transcript;
      }
      setFinal([base, fin.trim()].filter(Boolean).join(" "));
      setParcial(par.trim());
      setMarca(t);
    };
    r.onend = () => {
      if (!micActivo.current) return;
      setFinal((f) => {
        base = f;
        return f;
      });
      try {
        r.start();
      } catch {}
    };
    r.onerror = (e) => setAviso(`Micrófono: ${e.error}`);
    rec.current = r;
    micActivo.current = true;
    setAviso("");
    r.start();
    setMic(true);
  };

  useEffect(
    () => () => {
      micActivo.current = false;
      rec.current?.stop();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const cola = final.length > 180 ? `…${final.slice(-180)}` : final;

  return (
    <main className="flex h-dvh flex-col gap-5 bg-noche px-10 pb-8 pt-7 text-tinta">
      <header className="flex items-baseline justify-between">
        <div className="flex items-baseline gap-4">
          <h1 className="text-[28px] font-extralight tracking-[-0.02em]">Carril rápido</h1>
          <span className="dato text-tinta-3">LiveGuide · visuales en menos de 1 s desde la palabra</span>
        </div>
        <span className="dato text-tinta-3">sin LLM · sin red · en el navegador</span>
      </header>

      <section className="relative min-h-0 flex-1 overflow-hidden rounded-[28px] border border-white/10 bg-noche-2">
        <CarrilRapido final={final} parcial={parcial} marca={marca} />
      </section>

      <section className="flex min-h-[3.2em] items-baseline gap-2 text-[22px] font-light leading-snug" aria-label="Transcripción">
        <span className="text-tinta-3">{cola}</span>
        <span className="text-tinta">{parcial}</span>
        {!final && !parcial && <span className="text-tinta-3">Elegí una frase o activá el micrófono y hablá.</span>}
      </section>

      <footer className="flex flex-wrap items-center gap-2 text-[14px]">
        <button
          type="button"
          onClick={alternarMic}
          className={
            mic
              ? "cursor-pointer rounded-full bg-vivo px-4 py-1.5 font-medium text-noche"
              : "boton-primario px-4"
          }
        >
          {mic ? "● Escuchando · cortar" : "Usar micrófono"}
        </button>
        <span className="mx-2 h-5 w-px bg-white/15" />
        {FRASES.map((f) => (
          <button
            key={f.id}
            type="button"
            data-frase={f.id}
            onClick={() => decir(f.id, f.texto)}
            className={`boton ${hablando === f.id ? "border-lima text-lima" : ""}`}
          >
            {f.nombre}
          </button>
        ))}
        <span className="mx-2 h-5 w-px bg-white/15" />
        <input
          className="campo w-[320px]"
          placeholder="Escribí y se dibuja mientras tipeás…"
          onChange={(e) => {
            parar();
            setParcial(e.target.value);
            setMarca(performance.now());
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const v = e.currentTarget.value.trim();
            if (v) setFinal((f) => (f ? `${f} ${v}` : v));
            setParcial("");
            e.currentTarget.value = "";
          }}
        />
        <label className="dato ml-2 flex items-center gap-2 text-tinta-3">
          ritmo
          <select className="campo py-1" value={ritmo} onChange={(e) => setRitmo(Number(e.target.value))}>
            <option value={200}>rápido</option>
            <option value={320}>charla</option>
            <option value={500}>lento</option>
          </select>
        </label>
        <button type="button" onClick={limpiar} className="boton ml-auto">
          Limpiar
        </button>
        {aviso && <span className="dato w-full text-vivo">{aviso}</span>}
      </footer>
    </main>
  );
}
