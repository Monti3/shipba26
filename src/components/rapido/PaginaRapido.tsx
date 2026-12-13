"use client";

/**
 * Banco de pruebas del carril rápido (/rapido): simula el habla palabra por
 * palabra (parcial que crece y se confirma al cerrar la oración) o usa el
 * reconocimiento de voz del navegador (es-AR, con parciales).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CarrilRapido } from "./CarrilRapido";

/** Frases de prueba por temática (docs/taxonomia-charlas.md): una por pieza, habla real. */
const FRASES: { id: string; tema: string; nombre: string; texto: string }[] = [
  { id: "mercado", tema: "Pitch", nombre: "Mercado", texto: "El mercado es de veinte mil millones de dólares, y nosotros apuntamos a un nicho de quinientos palos." },
  { id: "embudo", tema: "Pitch", nombre: "Embudo", texto: "De mil personas que entran, cien se registran y diez terminan pagando." },
  { id: "traccion", tema: "Pitch", nombre: "Tracción", texto: "Pasamos de diez a cuarenta clientes, y este año llegamos a cien." },
  { id: "ronda", tema: "Pitch", nombre: "Ronda", texto: "Estamos levantando medio millón de dólares." },
  { id: "pitch", tema: "Pitch", nombre: "Plata y %", texto: "Facturamos casi 2,5 millones de dólares, el 35% viene de afuera y el 62 por ciento de los clientes vuelve." },
  { id: "latencia", tema: "Tecnología", nombre: "Latencia", texto: "Bajamos la latencia de doscientos milisegundos a menos de cincuenta." },
  { id: "factor", tema: "IA", nombre: "Diez veces", texto: "Es diez veces más barato que hace un año." },
  { id: "diabetes", tema: "Salud", nombre: "Uno de cada", texto: "Uno de cada diez adultos tiene diabetes." },
  { id: "fiebre", tema: "Salud", nombre: "Fiebre", texto: "Con más de treinta y ocho de fiebre, consultá." },
  { id: "reparto", tema: "Finanzas", nombre: "Reparto", texto: "Un cuarto en bonos, la mitad en acciones y el resto en efectivo." },
  { id: "ahorro", tema: "Finanzas", nombre: "Lucas por mes", texto: "Si ponés diez lucas por mes durante cinco años." },
  { id: "meta", tema: "Ventas", nombre: "Meta", texto: "Facturamos tres palos y medio, la meta era cuatro." },
  { id: "ranking", tema: "Deporte", nombre: "Ranking", texto: "Terminó segundo en la general." },
  { id: "mundiales", tema: "Deporte", nombre: "Años", texto: "Argentina salió campeón en el setenta y ocho, en el ochenta y seis y en el dos mil veintidós." },
  { id: "clima", tema: "Clima", nombre: "Rango", texto: "Mañana la temperatura va a estar entre veinte y treinta grados." },
  { id: "emisiones", tema: "Clima", nombre: "Emisiones", texto: "El transporte es casi un cuarto de las emisiones." },
  { id: "energia", tema: "Energía", nombre: "Equivalencia", texto: "El parque eólico tiene cien megavatios, alcanza para cien mil casas." },
  { id: "escala", tema: "Educación", nombre: "Del 1 al 10", texto: "Del uno al diez, ¿cuánto entendieron la clase de hoy?" },
  { id: "aula", tema: "Educación", nombre: "Pasos", texto: "Primero leen, después discuten y al final escriben." },
  { id: "receta", tema: "Cocina", nombre: "Lista", texto: "Doscientos gramos de harina, tres huevos y una taza de leche." },
  { id: "versus", tema: "Debate", nombre: "Versus", texto: "Por un lado es más rápido, por el otro sale más caro." },
  { id: "remera", tema: "Moda", nombre: "Composición", texto: "La remera es ochenta por ciento algodón y veinte poliéster." },
  { id: "historia", tema: "Historia", nombre: "Línea", texto: "La empresa nació en 2015, en 2018 lanzamos la app, en 2021 abrimos la oficina y en 2024 salimos a bolsa." },
  { id: "gira", tema: "Viajes", nombre: "Globo", texto: "La gira arranca en Buenos Aires, sigue en Ciudad de México, Madrid y termina en Tokio." },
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
        if (/[.!?…]$/.test(w)) {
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
        <div className="flex max-w-[min(1100px,70vw)] flex-wrap items-center gap-x-1.5 gap-y-1.5">
          {FRASES.map((f, i) => (
            <span key={f.id} className="contents">
              {(i === 0 || FRASES[i - 1].tema !== f.tema) && <span className="dato ml-2 text-tinta-3">{f.tema}</span>}
              <button
                type="button"
                data-frase={f.id}
                onClick={() => decir(f.id, f.texto)}
                className={`boton px-2.5 py-1 text-[13px] ${hablando === f.id ? "border-lima text-lima" : ""}`}
              >
                {f.nombre}
              </button>
            </span>
          ))}
        </div>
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
