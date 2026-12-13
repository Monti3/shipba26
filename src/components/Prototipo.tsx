"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generarRica } from "@/lib/artista";
import { BRIEF_POR_DEFECTO, BriefSchema, glosarioDesdeTexto, type Brief } from "@/lib/brief";
import { Director, type MetricaLectura, type Modo } from "@/lib/director";
import { precargarFuente } from "@/lib/documento";
import { segmentosDesdeJson } from "@/lib/importar";
import {
  actualizarRica,
  aplicarLectura,
  CONFIANZA_MINIMA,
  lienzoVacio,
  VENTANAS_SEGUIDAS,
  type EstadoLienzo,
  type Lectura,
} from "@/lib/lienzo";
import { EXTENSIONES_ACEPTADAS, prepararAudio } from "@/lib/audio";
import { escuchar } from "@/lib/microfono";
import { Reproductor } from "@/lib/reproductor";
import { palabrasDe, type Segmento } from "@/lib/segmento";
import { Lienzo } from "./Lienzo";

type Log = { t: number; texto: string; tipo: "info" | "error" };
type Motor = "whisper-local" | "elevenlabs" | "openai";

const MAX_INTENTOS = 2;
const ESPERA_PRUEBA_MS = 15000;

/** En la web (Vercel) el cuerpo de una función tiene un límite de ~4,5 MB. */
const LIMITE_WEB_MB = 4.3;

function esLocal() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

/** Manda un archivo (o un tramo) a /api/transcribir y devuelve sus segmentos. */
async function pedirTranscripcion(audio: Blob, nombre: string, motor: Motor, signal?: AbortSignal): Promise<Segmento[]> {
  const fd = new FormData();
  fd.append("audio", audio, nombre);
  fd.append("motor", motor);
  const res = await fetch("/api/transcribir", { method: "POST", body: fd, signal });
  const texto = await res.text();
  let datos: { error?: string; segmentos?: Segmento[] };
  try {
    datos = JSON.parse(texto);
  } catch {
    if (res.status === 413) {
      throw new Error(`el archivo es demasiado grande para la web (máx. ~${LIMITE_WEB_MB} MB por pedido).`);
    }
    throw new Error(`el servidor respondió ${res.status}: ${texto.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(datos.error ?? `error ${res.status}`);
  return datos.segmentos ?? [];
}

/** Corre fn sobre los items con a lo sumo `limite` en paralelo, conservando el orden. */
async function enParalelo<T, R>(items: T[], limite: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      salida[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
  return salida;
}

function desplazar(seg: Segmento, ms: number): Segmento {
  if (!ms) return seg;
  return {
    ...seg,
    startMs: seg.startMs + ms,
    endMs: seg.endMs + ms,
    words: seg.words?.map((w) => ({ ...w, startMs: w.startMs + ms, endMs: w.endMs + ms })),
  };
}

function formatoDuracion(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

export function Prototipo() {
  /* ---------------- estado ---------------- */
  const [segmentos, setSegmentos] = useState<Segmento[] | null>(null);
  const [fuente, setFuente] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [archivoAudio, setArchivoAudio] = useState<File | null>(null);
  const [motor, setMotor] = useState<Motor>("whisper-local");
  // Whisper local solo existe si la app corre en tu compu; en la web arrancamos con la API.
  useEffect(() => {
    if (!esLocal()) queueMicrotask(() => setMotor("openai"));
  }, []);
  const [transcribiendo, setTranscribiendo] = useState(false);

  const [brief, setBrief] = useState<Brief>(BRIEF_POR_DEFECTO);
  const [verBrief, setVerBrief] = useState(false);
  const [modo, setModo] = useState<Modo>("gpt");
  const [proveedores, setProveedores] = useState<Record<"gpt" | "claude", { disponible: boolean; director: string }> | null>(null);

  const [lienzo, setLienzo] = useState<EstadoLienzo>(lienzoVacio);
  const [parciales, setParciales] = useState<Record<string, string>>({});
  const [tMs, setTMs] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [velocidad, setVelocidad] = useState(1);
  const [seguir, setSeguir] = useState(true);
  const [interactiva, setInteractiva] = useState<string | null>(null);
  const [verTodo, setVerTodo] = useState(0);
  const [fuenteLista, setFuenteLista] = useState(false);
  const [paneles, setPaneles] = useState(true);

  const [logs, setLogs] = useState<Log[]>([]);
  const [ultima, setUltima] = useState<MetricaLectura | null>(null);
  const [latencias, setLatencias] = useState<number[]>([]);

  /* ---------------- refs (fuente de verdad para callbacks) ---------------- */
  const lienzoRef = useRef(lienzo);
  const briefRef = useRef(brief);
  const modoRef = useRef(modo);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioRespaldo = useRef<File | null>(null);
  const reproductorRef = useRef<Reproductor | null>(null);
  const abortos = useRef(new Map<string, AbortController>());
  const parcialesRef = useRef<Record<string, string>>({});
  const rafParcial = useRef(0);
  const tickRef = useRef(0);
  const espera = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => void (briefRef.current = brief), [brief]);
  useEffect(() => void (modoRef.current = modo), [modo]);

  // Proveedor de IA: el último elegido, o el que tenga clave en este deploy.
  useEffect(() => {
    fetch("/api/proveedores")
      .then((r) => r.json())
      .then((p) => {
        setProveedores(p);
        const guardado = localStorage.getItem("lg-modo") as Modo | null;
        if (guardado === "simulado" || (guardado && p[guardado]?.disponible)) setModo(guardado);
        else if (!p.gpt.disponible && p.claude.disponible) setModo("claude");
      })
      .catch(() => {});
  }, []);
  const elegirModo = (m: Modo) => {
    setModo(m);
    localStorage.setItem("lg-modo", m);
  };

  const fijarLienzo = useCallback((siguiente: EstadoLienzo) => {
    lienzoRef.current = siguiente;
    setLienzo(siguiente);
  }, []);

  const log = useCallback((texto: string, tipo: Log["tipo"] = "info") => {
    setLogs((l) => [...l.slice(-60), { t: Date.now(), texto, tipo }]);
  }, []);

  useEffect(() => {
    precargarFuente().then(() => setFuenteLista(true));
    try {
      const guardado = localStorage.getItem("lg-brief");
      if (guardado) {
        const previo = BriefSchema.parse(JSON.parse(guardado));
        queueMicrotask(() => setBrief(previo));
      }
    } catch {}
  }, []);
  useEffect(() => {
    localStorage.setItem("lg-brief", JSON.stringify(brief));
  }, [brief]);

  // Tecla H: oculta/muestra los paneles (modo escenario). Esc: sale del modo interactivo.
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      if (e.key === "h" || e.key === "H") setPaneles((p) => !p);
      if (e.key === "Escape") setInteractiva(null);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, []);

  /* ---------------- slide rica: generar, probar, reintentar ---------------- */
  const pintarParcial = useCallback((id: string, texto: string | null) => {
    if (texto === null) delete parcialesRef.current[id];
    else parcialesRef.current[id] = texto;
    cancelAnimationFrame(rafParcial.current);
    rafParcial.current = requestAnimationFrame(() => setParciales({ ...parcialesRef.current }));
  }, []);

  const { lanzarRica, fallarRica } = useMemo(() => {
    async function lanzarRica(id: string, reintento: { error: string; codigo: string | null } | null = null) {
      const slide = lienzoRef.current.slides[id];
      if (!slide) return;
      abortos.current.get(id)?.abort();
      const control = new AbortController();
      abortos.current.set(id, control);
      const version = slide.rica.version + 1;
      fijarLienzo(
        actualizarRica(lienzoRef.current, id, {
          estado: "generando",
          version,
          intentos: slide.rica.intentos + 1,
          error: undefined,
        }),
      );
      log(`«${slide.titulo}»: ${reintento ? "reintento de" : "generando"} slide interactiva`);
      try {
        const { html, ms } = await generarRica(
          lienzoRef.current.slides[id],
          briefRef.current,
          modoRef.current,
          reintento,
          (t) => pintarParcial(id, t),
          control.signal,
        );
        if (lienzoRef.current.slides[id]?.rica.version !== version) return;
        fijarLienzo(actualizarRica(lienzoRef.current, id, { estado: "probando", html, ms }));
        // Si el iframe no avisa nada en un rato, se considera roto.
        clearTimeout(espera.current.get(id));
        espera.current.set(
          id,
          setTimeout(() => {
            const s = lienzoRef.current.slides[id];
            if (s?.rica.version === version && s.rica.estado === "probando") {
              fallarRica(id, version, "la slide no terminó de cargar");
            }
          }, ESPERA_PRUEBA_MS),
        );
      } catch (e) {
        if (control.signal.aborted) return;
        fallarRica(id, version, (e as Error).message);
      } finally {
        pintarParcial(id, null);
      }
    }

    function fallarRica(id: string, version: number, error: string) {
      const s = lienzoRef.current.slides[id];
      if (!s || s.rica.version !== version) return;
      clearTimeout(espera.current.get(id));
      if (s.rica.intentos < MAX_INTENTOS) {
        log(`«${s.titulo}»: la slide interactiva falló (${error}); reintento con el error`, "error");
        void lanzarRica(id, { error, codigo: s.rica.html });
      } else {
        log(`«${s.titulo}»: falló dos veces; queda la slide base`, "error");
        fijarLienzo(actualizarRica(lienzoRef.current, id, { estado: "fallo", error }));
      }
    }
    return { lanzarRica, fallarRica };
  }, [fijarLienzo, log, pintarParcial]);

  // Mensajes de los iframes: «listo» o «error» (token = id:tipo:versión).
  useEffect(() => {
    const alMensaje = (e: MessageEvent) => {
      const d = e.data as { lg?: boolean; token?: string; tipo?: string; detalle?: string };
      if (!d?.lg || typeof d.token !== "string") return;
      const [id, clase, v] = d.token.split(":");
      if (clase !== "rica") return;
      const s = lienzoRef.current.slides[id];
      if (!s || s.rica.version !== Number(v)) return;
      if (d.tipo === "listo" && s.rica.estado === "probando") {
        clearTimeout(espera.current.get(id));
        fijarLienzo(actualizarRica(lienzoRef.current, id, { estado: "lista" }));
        log(`«${s.titulo}»: slide interactiva lista (${((s.rica.ms ?? 0) / 1000).toFixed(1)} s)`);
      } else if (d.tipo === "error" && (s.rica.estado === "probando" || s.rica.estado === "lista")) {
        fallarRica(id, s.rica.version, d.detalle ?? "error");
      }
    };
    window.addEventListener("message", alMensaje);
    return () => window.removeEventListener("message", alMensaje);
  }, [fallarRica, fijarLienzo, log]);

  /* ---------------- director ---------------- */
  const [director] = useState(
    () =>
      new Director({
        modo: () => modoRef.current,
        brief: () => briefRef.current,
        lienzo: () => lienzoRef.current,
        aplicar: (l: Lectura, ventana: string, t: number) => {
          const r = aplicarLectura(lienzoRef.current, l, t, ventana);
          fijarLienzo(r.estado);
          const s = r.estado.actual ? r.estado.slides[r.estado.actual] : null;
          log(
            `· ${l.accion} · ${l.tipo} · rico ${l.visual_rico ? "sí" : "no"} · ${l.confianza.toFixed(2)} · racha ${s?.racha ?? 0}/${VENTANAS_SEGUIDAS}`,
          );
          if (r.efecto === "nueva" && s) log(`Nueva slide: «${s.titulo}» (${l.tipo})`);
          if (r.efecto === "ampliada" && s) log(`Crece «${s.titulo}»`);
          if (r.pedirRica) void lanzarRica(r.pedirRica);
        },
        alMedir: (m) => {
          setUltima(m);
          setLatencias((l) => [...l.slice(-19), m.ms]);
        },
        alLog: log,
      }),
  );

  /* ---------------- reproducción ---------------- */
  const [micro, setMicro] = useState<"inactivo" | "inicio" | "activo" | "fin">("inactivo");
  const enVivo = micro !== "inactivo";
  const sesion = useRef<AbortController | null>(null);
  const detenerMicro = useRef<() => void>(() => {});
  useEffect(() => () => sesion.current?.abort(), []);

  const prepararReproductor = useCallback(
    (segs: Segmento[]) => {
      reproductorRef.current?.detener();
      const r = new Reproductor(segs, {
        alSegmento: (s) => director.recibir(s),
        alTick: (t) => {
          const ahora = performance.now();
          if (ahora - tickRef.current > 80) {
            tickRef.current = ahora;
            setTMs(t);
          }
        },
        alTerminar: () => {
          setReproduciendo(false);
          director.terminar();
          log("Fin del audio");
        },
      });
      r.usarAudio(audioRef.current && audioUrl ? audioRef.current : null);
      r.setVelocidad(velocidad);
      reproductorRef.current = r;
    },
    [audioUrl, director, log, velocidad],
  );

  useEffect(() => {
    if (segmentos && !enVivo) prepararReproductor(segmentos);
    // Solo al cambiar de transcripción o de audio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentos, audioUrl, enVivo]);

  const reiniciar = useCallback(() => {
    reproductorRef.current?.detener();
    director.reiniciar();
    abortos.current.forEach((a) => a.abort());
    abortos.current.clear();
    espera.current.forEach((t) => clearTimeout(t));
    parcialesRef.current = {};
    setParciales({});
    fijarLienzo(lienzoVacio());
    setReproduciendo(false);
    setTMs(0);
    setUltima(null);
    setLatencias([]);
    setInteractiva(null);
    setSeguir(true);
  }, [director, fijarLienzo]);

  const iniciarMicro = async () => {
    const control = new AbortController();
    sesion.current = control;
    setMicro("inicio");
    const lista: Segmento[] = [];
    const finalizar = (error?: Error) => {
      control.abort();
      director.terminar();
      setMicro("inactivo");
      log(error ? error.message : "Micrófono detenido", error ? "error" : "info");
    };
    try {
      detenerMicro.current = await escuchar(control.signal, async (wav, desde) => {
        const nuevos = await pedirTranscripcion(wav, "voz.wav", motor, control.signal);
        if (control.signal.aborted) return;
        for (const seg of nuevos) {
          const actual = { ...desplazar(seg, desde), id: "voz-" + (lista.length + 1) };
          lista.push(actual);
          director.recibir(actual);
          setTMs(actual.endMs);
        }
        if (lista.length) setSegmentos([...lista]);
      }, finalizar);
      if (control.signal.aborted) return;
      reiniciar();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
      setArchivoAudio(null);
      setSegmentos(null);
      setFuente("Micrófono · " + motor);
      setMicro("activo");
      log("Escuchando con Whisper. Los subtítulos aparecen por frases.");
    } catch (error) {
      if (!control.signal.aborted) {
        control.abort();
        setMicro("inactivo");
        log("Micrófono: " + (error as Error).message, "error");
      }
    }
  };

  const alternarPlay = async () => {
    const r = reproductorRef.current;
    if (!r) return;
    if (reproduciendo) {
      r.pause();
      setReproduciendo(false);
    } else {
      try {
        if (r.finalizado) reiniciar();
        await r.play();
        setReproduciendo(!r.finalizado);
      } catch (e) {
        log(`No pude reproducir: ${(e as Error).message}`, "error");
      }
    }
  };

  /* ---------------- carga de audio y transcripción ---------------- */
  const cargarTranscripcion = (segs: Segmento[], nombre: string) => {
    reiniciar();
    setSegmentos(segs);
    setFuente(nombre);
    log(`Transcripción cargada: ${segs.length} segmentos (${nombre})`);
  };

  const alElegirAudio = (f: File | undefined) => {
    if (!f) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    // Un audio nuevo invalida la transcripción anterior (por ejemplo, la de la demo).
    reiniciar();
    setSegmentos(null);
    setFuente("");
    setArchivoAudio(f);
    setAudioUrl(URL.createObjectURL(f));
    const mb = f.size / 1024 / 1024;
    log(`Audio: ${f.name} (${mb.toFixed(1)} MB). Ahora tocá «Transcribir»: se habilita ▶ Reproducir cuando termina.`);
  };

  const alElegirJson = async (f: File | undefined) => {
    if (!f) return;
    try {
      cargarTranscripcion(segmentosDesdeJson(JSON.parse(await f.text())), f.name);
    } catch (e) {
      log(`JSON inválido: ${(e as Error).message}`, "error");
    }
  };

  const transcribir = async () => {
    if (!archivoAudio) return;
    setTranscribiendo(true);
    const t0 = performance.now();
    try {
      let segs: Segmento[];
      if (motor === "whisper-local") {
        // Whisper local usa ffmpeg: abre cualquier formato y no tiene límite de tamaño.
        log(`Transcribiendo con Whisper local…`);
        segs = await pedirTranscripcion(archivoAudio, archivoAudio.name, motor);
      } else {
        log(`Preparando el audio de ${archivoAudio.name}…`);
        const prep = await prepararAudio(archivoAudio);
        const n = prep.tramos.length;
        log(
          `Audio de ${formatoDuracion(prep.duracionMs)}` +
            (n > 1 ? ` en ${n} tramos` : "") +
            `. Transcribiendo con ${motor === "openai" ? "Whisper (API)" : "ElevenLabs"}…`,
        );
        let hechos = 0;
        const partes = await enParalelo(prep.tramos, 3, async (tramo, i) => {
          const s = await pedirTranscripcion(tramo.wav, `tramo-${i + 1}.wav`, motor);
          hechos++;
          if (n > 1) log(`Tramo ${hechos}/${n} listo`);
          return s.map((seg) => desplazar(seg, tramo.desdeMs));
        });
        segs = partes.flat().map((seg, i) => ({ ...seg, id: `seg-${i + 1}` }));
      }
      if (!segs.length) throw new Error("no se detectó voz en el audio");
      cargarTranscripcion(segs, `${motor}:${archivoAudio.name}`);
      log(`Transcripto en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      log(`Transcripción: ${(e as Error).message}`, "error");
    } finally {
      setTranscribiendo(false);
    }
  };

  /** Si el navegador no puede reproducir el archivo (algunos videos), se usa su audio decodificado. */
  const alFallarAudio = async () => {
    if (!archivoAudio || audioRespaldo.current === archivoAudio) return;
    audioRespaldo.current = archivoAudio;
    try {
      const prep = await prepararAudio(archivoAudio);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(URL.createObjectURL(prep.completo));
      log("El navegador no reproduce este formato: se usa solo su audio.");
    } catch (e) {
      log(`No pude reproducir el archivo: ${(e as Error).message}`, "error");
    }
  };

  const usarDemo = async () => {
    try {
      const [json, audio] = await Promise.all([
        fetch("/fixtures/charla-demo.json").then((r) => r.json()),
        fetch("/fixtures/charla-demo.mp3").then((r) => (r.ok ? r.blob() : null)),
      ]);
      if (audio) {
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setArchivoAudio(new File([audio], "charla-demo.mp3", { type: "audio/mpeg" }));
        setAudioUrl(URL.createObjectURL(audio));
      }
      cargarTranscripcion(segmentosDesdeJson(json), "charla-demo");
      if (json.brief) setBrief(BriefSchema.parse({ ...BRIEF_POR_DEFECTO, ...json.brief }));
    } catch (e) {
      log(`Demo: ${(e as Error).message}`, "error");
    }
  };

  const descargarTranscripcion = () => {
    if (!segmentos) return;
    const blob = new Blob([JSON.stringify({ fuente, segmentos }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${fuente.replace(/[^\w.-]+/g, "_") || "transcripcion"}.json`;
    a.click();
  };

  /* ---------------- subtítulos ---------------- */
  const subtitulo = useMemo(() => {
    if (!segmentos) return null;
    const seg = segmentos.find((s) => s.startMs <= tMs && tMs <= s.endMs + 600);
    if (!seg) return null;
    const palabras = palabrasDe(seg).filter((p) => p.startMs <= tMs);
    return palabras.slice(-14).map((p) => p.w).join(" ");
  }, [segmentos, tMs]);

  const duracion = segmentos?.[segmentos.length - 1]?.endMs ?? 0;
  const promedio = latencias.length ? latencias.reduce((a, b) => a + b, 0) / latencias.length : 0;
  const actual = lienzo.actual ? lienzo.slides[lienzo.actual] : null;

  /* ---------------- UI ---------------- */
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[var(--lg-tinta)] text-[var(--lg-papel)]">
      <audio ref={audioRef} src={audioUrl ?? undefined} preload="auto" onError={alFallarAudio} />

      <ReactFlowProvider>
        <Lienzo
          estado={lienzo}
          paleta={brief.paleta}
          parciales={parciales}
          seguir={seguir}
          interactiva={interactiva}
          fuenteLista={fuenteLista}
          verTodo={verTodo}
          alElegir={(id) => {
            setInteractiva(id);
            setSeguir(false);
          }}
          alSoltar={() => setInteractiva(null)}
        />
      </ReactFlowProvider>

      {/* Barra superior */}
      {paneles && (
      <header className="absolute inset-x-4 top-4 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[var(--lg-grafito)]/90 px-4 py-3 text-sm shadow-2xl backdrop-blur">
        <span className="mr-2 text-lg font-semibold tracking-tight">
          Live<span className="text-[var(--lg-violeta)]">Guide</span>
          <span className="ml-2 text-xs font-normal text-white/40">motor de slides · prototipo · H oculta paneles</span>
        </span>

        <label className="boton">
          Audio
          <input disabled={enVivo || transcribiendo} type="file" accept={EXTENSIONES_ACEPTADAS} className="hidden" onChange={(e) => alElegirAudio(e.target.files?.[0])} />
        </label>
        <select className="campo" disabled={enVivo || transcribiendo} value={motor} onChange={(e) => setMotor(e.target.value as Motor)}>
          <option value="whisper-local">Whisper local</option>
          <option value="elevenlabs">ElevenLabs</option>
          <option value="openai">Whisper (API OpenAI)</option>
        </select>
        {motor !== "elevenlabs" && (
          <button className="boton-primario"
            disabled={transcribiendo || reproduciendo || micro === "fin"}
            onClick={() => {
              if (micro === "inicio") {
                sesion.current?.abort();
                setMicro("inactivo");
              } else if (micro === "activo") {
                setMicro("fin");
                detenerMicro.current();
              } else void iniciarMicro();
            }}>
            {micro === "inicio" ? "Cancelar" : micro === "activo" ? "● Detener micrófono" :
              micro === "fin" ? "Terminando…" : "Whisper en vivo"}
          </button>
        )}
        <button
          className={archivoAudio && !segmentos && !transcribiendo ? "boton-primario" : "boton"}
          disabled={enVivo || !archivoAudio || transcribiendo}
          onClick={transcribir}
        >
          {transcribiendo ? "Transcribiendo…" : "Transcribir"}
        </button>
        <label className="boton">
          Cargar JSON
          <input disabled={enVivo || transcribiendo} type="file" accept="application/json,.json" className="hidden" onChange={(e) => alElegirJson(e.target.files?.[0])} />
        </label>
        <button className="boton" disabled={enVivo || transcribiendo} onClick={usarDemo}>Demo</button>
        {segmentos && (
          <button className="boton" onClick={descargarTranscripcion} title="Guardar la transcripción para no volver a pagarla">
            ↓ JSON
          </button>
        )}

        <span className="mx-1 h-6 w-px bg-white/15" />

        <button
          className="boton-primario"
          disabled={enVivo || !segmentos}
          onClick={alternarPlay}
          title={segmentos ? undefined : "Primero transcribí el audio, cargá un JSON o tocá «Demo»"}
        >
          {reproduciendo ? "Pausa" : "▶ Reproducir"}
        </button>
        <button className="boton" disabled={enVivo || !segmentos} onClick={reiniciar}>Reiniciar</button>
        <select
          className="campo"
          value={velocidad}
          onChange={(e) => {
            const v = Number(e.target.value);
            setVelocidad(v);
            reproductorRef.current?.setVelocidad(v);
          }}
        >
          {[1, 1.25, 1.5, 2].map((v) => (
            <option key={v} value={v}>{v}×</option>
          ))}
        </select>

        <span className="mx-1 h-6 w-px bg-white/15" />

        <select className="campo" value={modo} onChange={(e) => elegirModo(e.target.value as Modo)} title="Qué IA arma las slides">
          <option value="gpt">
            GPT{proveedores ? ` · ${proveedores.gpt.director}` : ""}{proveedores && !proveedores.gpt.disponible ? " (sin clave)" : ""}
          </option>
          <option value="claude">
            Claude{proveedores ? ` · ${proveedores.claude.director}` : ""}{proveedores && !proveedores.claude.disponible ? " (sin clave)" : ""}
          </option>
          <option value="simulado">Simulado (sin IA)</option>
        </select>
        <button className="boton" onClick={() => setVerBrief((v) => !v)}>Brief</button>

        <span className="ml-auto flex items-center gap-2">
          <button className={seguir ? "boton-primario" : "boton"} onClick={() => { setSeguir(true); setInteractiva(null); }}>
            {seguir ? "Siguiendo al speaker" : "Seguir al speaker"}
          </button>
          <button className="boton" onClick={() => { setSeguir(false); setVerTodo((n) => n + 1); }}>Ver todo</button>
        </span>

        {segmentos && (
          <div className="mt-1 h-1 w-full overflow-hidden rounded bg-white/10">
            <div className="h-full bg-[var(--lg-violeta)]" style={{ width: `${duracion ? (100 * tMs) / duracion : 0}%` }} />
          </div>
        )}
      </header>
      )}

      {/* Brief del speaker (LG-41) */}
      {paneles && verBrief && (
        <aside className="absolute right-4 top-28 z-20 w-[360px] space-y-3 rounded-2xl border border-white/10 bg-[var(--lg-grafito)]/95 p-4 text-sm shadow-2xl backdrop-blur">
          <h2 className="text-base font-semibold">Brief del speaker</h2>
          <p className="text-white/50">Se carga antes de la charla y orienta a la IA.</p>
          <label className="block space-y-1">
            <span className="text-white/70">Contexto</span>
            <textarea
              className="campo h-28 w-full"
              value={brief.contexto}
              placeholder="De qué trata la charla y para quién es"
              onChange={(e) => setBrief({ ...brief, contexto: e.target.value })}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-white/70">Glosario (separado por comas)</span>
            <input
              className="campo w-full"
              defaultValue={brief.glosario.join(", ")}
              placeholder="LiveGuide, Supabase, bypass coronario"
              onBlur={(e) => setBrief({ ...brief, glosario: glosarioDesdeTexto(e.target.value) })}
            />
          </label>
          <div className="grid grid-cols-4 gap-2">
            {(["fondo", "texto", "acento", "acento2"] as const).map((k) => (
              <label key={k} className="space-y-1 text-center text-xs text-white/60">
                <input
                  type="color"
                  className="h-9 w-full cursor-pointer rounded border border-white/10 bg-transparent"
                  value={brief.paleta[k]}
                  onChange={(e) => setBrief({ ...brief, paleta: { ...brief.paleta, [k]: e.target.value } })}
                />
                {k}
              </label>
            ))}
          </div>
          <button className="boton" onClick={() => setBrief(BRIEF_POR_DEFECTO)}>Volver a LiveGuide</button>
        </aside>
      )}

      {/* Métricas y registro */}
      {paneles && (
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 w-[380px] space-y-2 text-xs">
        <div className="pointer-events-auto rounded-xl border border-white/10 bg-[var(--lg-grafito)]/90 p-3 backdrop-blur">
          <div className="mb-1 flex justify-between text-white/60">
            <span>{fuente || "Sin transcripción"} · {modo === "simulado" ? "simulado" : modo === "claude" ? "Claude" : "GPT"}</span>
            <span>{(tMs / 1000).toFixed(1)} / {(duracion / 1000).toFixed(0)} s</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Dato etiqueta="director" valor={ultima ? `${(ultima.ms / 1000).toFixed(1)} s` : "—"} />
            <Dato etiqueta="promedio" valor={promedio ? `${(promedio / 1000).toFixed(1)} s` : "—"} />
            <Dato etiqueta="slides" valor={String(lienzo.orden.length)} />
          </div>
          {ultima && (
            <div className="mt-2 text-white/70">
              Última lectura: <b className="text-[var(--lg-lavanda)]">{ultima.lectura.accion}</b> · {ultima.lectura.tipo} · confianza{" "}
              {ultima.lectura.confianza.toFixed(2)}
              {actual && (
                <>
                  {" "}· racha {actual.racha}/{VENTANAS_SEGUIDAS}
                  {ultima.lectura.visual_rico && ultima.lectura.confianza < CONFIANZA_MINIMA && " (confianza baja)"}
                </>
              )}
            </div>
          )}
        </div>
        <div className="pointer-events-auto max-h-40 overflow-y-auto rounded-xl border border-white/10 bg-[var(--lg-grafito)]/90 p-3 font-mono backdrop-blur">
          {logs.length === 0 && <div className="text-white/40">Cargá un audio y su transcripción, o tocá «Demo».</div>}
          {logs.slice(-12).map((l) => (
            <div key={l.t + l.texto} className={l.tipo === "error" ? "text-red-300" : "text-white/70"}>
              {l.texto}
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Subtítulos */}
      {subtitulo && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 max-w-[56vw] -translate-x-1/2 rounded-xl bg-black/70 px-5 py-3 text-center text-xl leading-snug backdrop-blur">
          {subtitulo}
        </div>
      )}
    </div>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rounded-lg bg-white/5 py-1.5">
      <div className="text-base font-semibold text-[var(--lg-papel)]">{valor}</div>
      <div className="text-white/50">{etiqueta}</div>
    </div>
  );
}
