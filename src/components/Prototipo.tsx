"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generarRica } from "@/lib/artista";
import { BRIEF_POR_DEFECTO, BriefSchema, glosarioDesdeTexto, type Brief } from "@/lib/brief";
import { calentarIA, Director, type MetricaLectura, type Modo } from "@/lib/director";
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
import { metricas as medir, useMetricas } from "@/lib/metricas";
import { EXTENSIONES_ACEPTADAS, prepararAudio } from "@/lib/audio";
import { escuchar } from "@/lib/microfono";
import { Reproductor } from "@/lib/reproductor";
import { palabrasDe, type Segmento } from "@/lib/segmento";
import { CharlaYouTube } from "./CharlaYouTube";
import { Lienzo } from "./Lienzo";
import { Proyeccion } from "./estudio/Proyeccion";
import { ALTO_FILA, ALTO_FRANJA } from "./estudio/Escenario";
import { PanelEnVivo } from "./PanelEnVivo";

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
  const [modo, setModo] = useState<Modo>("claude");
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
  const [paneles, setPaneles] = useState(false);
  const [vivo, setVivo] = useState(false);

  const [logs, setLogs] = useState<Log[]>([]);
  const [ultima, setUltima] = useState<MetricaLectura | null>(null);
  const [latencias, setLatencias] = useState<number[]>([]);
  /** Métricas del tiempo real (director, primer token, primer dibujo, slide lista): ver src/lib/metricas.ts. */
  const metricas = useMetricas();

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
  const alNuevaIdea = useRef<((tituloAnterior: string) => void) | null>(null);
  const registrarCorte = useCallback((fn: ((tituloAnterior: string) => void) | null) => {
    alNuevaIdea.current = fn;
  }, []);

  useEffect(() => void (briefRef.current = brief), [brief]);
  useEffect(() => void (modoRef.current = modo), [modo]);

  // Proveedor de IA: el último elegido, o Claude si tiene clave (si no, GPT).
  useEffect(() => {
    fetch("/api/proveedores")
      .then((r) => r.json())
      .then((p) => {
        setProveedores(p);
        const guardado = localStorage.getItem("lg-modo") as Modo | null;
        if (guardado === "simulado" || (guardado && p[guardado]?.disponible)) setModo(guardado);
        else if (p.claude.disponible) setModo("claude");
        else if (p.gpt.disponible) setModo("gpt");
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
    calentarIA(); // deja la caché del prompt lista antes de la primera slide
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
        medir.lista(id);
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
          const previa = lienzoRef.current.actual ? lienzoRef.current.slides[lienzoRef.current.actual] : null;
          const r = aplicarLectura(lienzoRef.current, l, t, ventana);
          // En vivo: al cerrarse una idea se corta el reel de la idea anterior.
          if (r.efecto === "nueva" && previa) alNuevaIdea.current?.(previa.titulo);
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

  /** Lo último que se oyó del video de YouTube (null: no hay ninguno sonando). */
  const [oidoYoutube, setOidoYoutube] = useState<string | null>(null);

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
    if (oidoYoutube !== null) return oidoYoutube.split(/\s+/).slice(-14).join(" ");
    if (!segmentos) return null;
    const seg = segmentos.find((s) => s.startMs <= tMs && tMs <= s.endMs + 600);
    if (!seg) return null;
    const palabras = palabrasDe(seg).filter((p) => p.startMs <= tMs);
    return palabras.slice(-14).map((p) => p.w).join(" ");
  }, [oidoYoutube, segmentos, tMs]);

  const duracion = segmentos?.[segmentos.length - 1]?.endMs ?? 0;
  const promedio = latencias.length ? latencias.reduce((a, b) => a + b, 0) / latencias.length : 0;
  const actual = lienzo.actual ? lienzo.slides[lienzo.actual] : null;

  /* ---------------- UI ---------------- */
  // Dos zonas que no se pisan: el escenario (tablero + estudio) y, a la derecha, la mesa
  // de pruebas en un cajón que empuja al escenario. H o «Herramientas» lo abren y cierran.
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--lg-tinta)] text-[var(--lg-papel)]">
      <main className="@container relative min-w-0 flex-1 overflow-hidden">
        <audio ref={audioRef} src={audioUrl ?? undefined} preload="auto" />

        {/* En vivo el tablero va entre la fila de arriba y la franja de subtítulos; el minimapa sobra. */}
                <div className={`absolute inset-x-0 ${vivo ? "lg-escenario" : ""}`} style={vivo ? { top: ALTO_FILA, bottom: ALTO_FRANJA } : { top: 0, bottom: 0 }}>
          {vivo ? (
            <Proyeccion estado={lienzo} paleta={brief.paleta} parciales={parciales} fuenteLista={fuenteLista} />
          ) : (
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
          )}
        </div>

        <PanelEnVivo
          director={director}
          registrarCorte={registrarCorte}
          alIniciar={reiniciar}
          alCambiarVivo={setVivo}
          alHerramientas={() => setPaneles((v) => !v)}
          mesaAbierta={paneles}
          modo={modo}
          contexto={brief.contexto}
          alCambiarContexto={(contexto) => setBrief((b) => ({ ...b, contexto }))}
          latenciaMs={ultima?.ms ?? null}
          slides={lienzo.orden.length}
          lienzo={lienzo}
          paleta={brief.paleta}
          log={log}
        />

        {/* Subtítulos del audio de prueba (en vivo los muestra el estudio). */}
        {subtitulo && !vivo && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 max-w-[64%] -translate-x-1/2 rounded-2xl bg-noche/80 px-5 py-3 text-center text-xl leading-snug backdrop-blur">
            {subtitulo}
          </div>
        )}
      </main>

      {/* Mesa de pruebas del motor (Juan): cajón lateral, nunca encima de la experiencia. */}
      <aside
        aria-label="Mesa de pruebas del motor"
        inert={!paneles}
        className={`relative z-[70] h-full shrink-0 overflow-hidden bg-noche-2 transition-[width] duration-300 ease-salida ${paneles ? "w-[400px] border-l border-linea" : "w-0"}`}
      >
        <div className="flex h-full w-[400px] flex-col text-sm">
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-linea pr-3 pl-5">
            <div className="min-w-0">
              <p className="text-[15px] font-medium">Mesa de pruebas</p>
              <p className="dato text-tinta-3">Motor de slides · prototipo</p>
            </div>
            <button
              type="button"
              onClick={() => setPaneles(false)}
              aria-label="Cerrar la mesa de pruebas (H)"
              className="ml-auto flex items-center gap-2 rounded-full py-2 pr-2 pl-3 text-tinta-2 transition-colors hover:bg-white/5 hover:text-tinta"
            >
              <kbd className="grid h-5 min-w-5 place-items-center rounded-md border border-white/15 px-1 font-mono text-[10px] text-tinta-3">H</kbd>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col divide-y divide-linea overflow-y-auto">
            <Seccion titulo="Fuente">
              <div className="flex flex-wrap gap-2">
                <button className="boton-primario" onClick={usarDemo}>Charla demo</button>
                <label className="boton">
                  Audio
                  <input type="file" accept={EXTENSIONES_ACEPTADAS} className="hidden" onChange={(e) => alElegirAudio(e.target.files?.[0])} />
                </label>
                <label className="boton">
                  Cargar JSON
                  <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => alElegirJson(e.target.files?.[0])} />
                </label>
                {segmentos && (
                  <button className="boton" onClick={descargarTranscripcion} title="Guardar la transcripción para no volver a pagarla">
                    ↓ JSON
                  </button>
                )}
              </div>
              <div className="mt-2 flex gap-2">
                <select className="campo min-w-0 flex-1" value={motor} onChange={(e) => setMotor(e.target.value as Motor)}>
                  <option value="whisper-local">Whisper local</option>
                  <option value="elevenlabs">ElevenLabs</option>
                  <option value="openai">Whisper (API OpenAI)</option>
                </select>
                <button className="boton" disabled={!archivoAudio || transcribiendo} onClick={transcribir}>
                  {transcribiendo ? "Transcribiendo…" : "Transcribir"}
                </button>
              </div>
              {motor !== "elevenlabs" && (
                <button
                  className="boton mt-2"
                  disabled={transcribiendo || reproduciendo || micro === "fin"}
                  onClick={() => {
                    if (micro === "inicio") {
                      sesion.current?.abort();
                      setMicro("inactivo");
                    } else if (micro === "activo") {
                      setMicro("fin");
                      detenerMicro.current();
                    } else void iniciarMicro();
                  }}
                >
                  {micro === "inicio" ? "Cancelar" : micro === "activo" ? "● Detener micrófono" : micro === "fin" ? "Terminando…" : "Whisper en vivo"}
                </button>
              )}
              <CharlaYouTube
                bloqueado={vivo || enVivo || transcribiendo || reproduciendo}
                log={log}
                alEmpezar={() => {
                  reiniciar();
                  if (audioUrl) URL.revokeObjectURL(audioUrl);
                  setAudioUrl(null);
                  setArchivoAudio(null);
                  setSegmentos(null);
                  setFuente("youtube");
                  setOidoYoutube("");
                }}
                alParcial={(t) => t && setOidoYoutube(t)}
                alFrase={(s) => {
                  director.recibir(s);
                  setOidoYoutube(s.text);
                  setTMs(s.endMs);
                }}
                alTerminar={(segs) => {
                  director.terminar();
                  setOidoYoutube(null);
                  if (segs.length) setSegmentos(segs);
                  log(`Video detenido: ${segs.length} frases. Con «↓ JSON» te las guardás para repetir la prueba.`);
                }}
              />
            </Seccion>

            <Seccion titulo="Reproducción" extra={`${(tMs / 1000).toFixed(1)} / ${(duracion / 1000).toFixed(0)} s`}>
              <div className="flex flex-wrap gap-2">
                <button className="boton-primario" disabled={!segmentos || oidoYoutube !== null} onClick={alternarPlay}>
                  {reproduciendo ? "Pausa" : "▶ Reproducir"}
                </button>
                <button className="boton" disabled={!segmentos} onClick={reiniciar}>Reiniciar</button>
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
              </div>
              <div className="mt-3 h-1 w-full overflow-hidden rounded bg-white/10">
                <div className="h-full bg-lima" style={{ width: `${duracion ? (100 * tMs) / duracion : 0}%` }} />
              </div>
              <p className="mt-2 truncate text-white/50">{fuente || "Sin transcripción"}</p>
            </Seccion>

            <Seccion titulo="Motor">
              <div className="flex flex-wrap gap-2">
                <select className="campo" value={modo} onChange={(e) => elegirModo(e.target.value as Modo)} title="Qué IA arma las slides">
                  <option value="claude">
                    Claude{proveedores ? ` · ${proveedores.claude.director}` : ""}{proveedores && !proveedores.claude.disponible ? " (sin clave)" : ""}
                  </option>
                  <option value="gpt">
                    GPT{proveedores ? ` · ${proveedores.gpt.director}` : ""}{proveedores && !proveedores.gpt.disponible ? " (sin clave)" : ""}
                  </option>
                  <option value="simulado">Simulado (sin IA)</option>
                </select>
                <button className={verBrief ? "boton-primario" : "boton"} onClick={() => setVerBrief((v) => !v)}>Brief</button>
                <button className={seguir ? "boton-primario" : "boton"} onClick={() => { setSeguir(true); setInteractiva(null); }}>
                  {seguir ? "Siguiendo" : "Seguir al speaker"}
                </button>
                <button className="boton" onClick={() => { setSeguir(false); setVerTodo((n) => n + 1); }}>Ver todo</button>
              </div>

              {/* Brief del speaker (LG-41) */}
              {verBrief && (
                <div className="mt-4 space-y-3">
                  <p className="text-white/50">Se carga antes de la charla y orienta a la IA.</p>
                  <label className="block space-y-1">
                    <span className="text-white/70">Contexto</span>
                    <textarea
                      className="campo h-24 w-full rounded-2xl"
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
                </div>
              )}
            </Seccion>

            <Seccion titulo="Métricas">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <Dato etiqueta="director" valor={ultima ? `${(ultima.ms / 1000).toFixed(1)} s` : "—"} />
                <Dato etiqueta="promedio" valor={promedio ? `${(promedio / 1000).toFixed(1)} s` : "—"} />
                <Dato etiqueta="slides" valor={String(lienzo.orden.length)} />
                <Dato etiqueta="1.er token" valor={seg(metricas.slide?.primerTokenMs)} />
                <Dato etiqueta="dibujando" valor={seg(metricas.slide?.primerDibujoMs)} />
                <Dato etiqueta="slide lista" valor={seg(metricas.slide?.listaMs)} />
              </div>
              {metricas.slide?.ideaADibujoMs != null && (
                <p className="mt-2 text-xs text-white/70">
                  Lectura → dibujando: <b className="text-[var(--lg-lavanda)]">{seg(metricas.slide.ideaADibujoMs)}</b>
                  {metricas.slide.ideaAListaMs != null && <> · → lista: {seg(metricas.slide.ideaAListaMs)}</>}
                  {metricas.slide.modelo && <> · {metricas.slide.modelo}{metricas.slide.rapido ? " (rápido)" : ""}</>}
                  {metricas.slide.cacheLeidos ? " · caché" : ""}
                </p>
              )}
              {ultima && (
                <p className="mt-2 text-xs text-white/70">
                  Última lectura: <b className="text-[var(--lg-lavanda)]">{ultima.lectura.accion}</b> · {ultima.lectura.tipo} · confianza{" "}
                  {ultima.lectura.confianza.toFixed(2)}
                  {actual && (
                    <>
                      {" "}· racha {actual.racha}/{VENTANAS_SEGUIDAS}
                      {ultima.lectura.visual_rico && ultima.lectura.confianza < CONFIANZA_MINIMA && " (confianza baja)"}
                    </>
                  )}
                </p>
              )}
            </Seccion>

            <Seccion titulo="Registro" crece>
              <div className="min-h-0 flex-1 overflow-y-auto font-mono text-xs leading-relaxed">
                {logs.length === 0 && <div className="text-white/40">Tocá «Charla demo» o cargá un audio y su transcripción.</div>}
                {logs.slice(-40).map((l) => (
                  <div key={l.t + l.texto} className={l.tipo === "error" ? "text-red-300" : "text-white/70"}>
                    {l.texto}
                  </div>
                ))}
              </div>
            </Seccion>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Seccion({ titulo, extra, crece = false, children }: { titulo: string; extra?: string; crece?: boolean; children: React.ReactNode }) {
  return (
    <section className={`px-5 py-4 ${crece ? "flex min-h-[180px] flex-1 flex-col" : ""}`}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="dato text-tinta-3">{titulo}</h3>
        {extra && <span className="dato text-tinta-3">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

const seg = (ms: number | null | undefined) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)} s`);

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rounded-lg bg-white/5 py-1.5">
      <div className="text-base font-semibold text-[var(--lg-papel)]">{valor}</div>
      <div className="text-white/50">{etiqueta}</div>
    </div>
  );
}
