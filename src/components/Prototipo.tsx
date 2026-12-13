"use client";

import { crearVisual } from "@/core/sesion/visual";
import { useStore } from "@/core/react";
import { EscenarioVisual } from "./estudio/EscenarioVisual";
import { PoliticaVisual } from "./estudio/politicaVisual";
import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generarPieza, generarRica } from "@/lib/artista";
import { BRIEF_POR_DEFECTO, BriefSchema, type Brief } from "@/lib/brief";
import { calentarIA, Director, type MetricaLectura, type Modo } from "@/lib/director";
import { politicaDe, usaEscena, type ModoMotor } from "@/core/dominio/motor";
import { cierraIdea, clasificarTransicion, type Transicion } from "@/core/dominio/transicion";
import { precargarFuente } from "@/lib/documento";
import { segmentosDesdeJson } from "@/lib/importar";
import { desplazar, enParalelo, esLocal, formatoDuracion, motorDeArchivo, pedirTranscripcion } from "@/lib/transcribir";
import {
  actualizarRica,
  aplicarInvestigacion,
  aplicarLectura,
  lienzoVacio,
  VENTANAS_SEGUIDAS,
  type EstadoLienzo,
  type Lectura,
  type Slide,
} from "@/lib/lienzo";
import { metricas as medir, useMetricas } from "@/lib/metricas";
import { prepararAudio } from "@/lib/audio";
import { escuchar } from "@/lib/microfono";
import { puntosSinDibujar, type Pieza } from "@/lib/piezas";
import { VozElevenLabs } from "@/core/adaptadores/voz-elevenlabs";
import { textoLatencia } from "@/core/dominio/escucha";
import { Reproductor } from "@/lib/reproductor";
import { palabrasDe, type Segmento } from "@/lib/segmento";
import { Lienzo } from "./Lienzo";
import { Proyeccion } from "./estudio/Proyeccion";
import { useCompacto, zonaEscenario } from "./estudio/pantalla";
import { MesaPruebas, type LogMesa, type MotorVoz, type ProveedoresIA } from "./mesa/MesaPruebas";
import { PanelEnVivo } from "./PanelEnVivo";
import { ElegirPantalla } from "./presentacion/ElegirPantalla";
import { Proyectada } from "./presentacion/Proyectada";
import { usePresentacion } from "./presentacion/usePresentacion";

type Log = LogMesa;
type Motor = MotorVoz;

const MAX_INTENTOS = 2;
const ESPERA_PRUEBA_MS = 15000;


/**
 * Estudio en vivo. `motor` llega decidido desde la URL (ver ElegirMotor): «v1» es el estudio de
 * siempre y «escena» las pruebas de Codex (/vivo?escena=1). El ensayo V2 NO monta este componente.
 */
export function Prototipo({ motor: motorModo = "v1" }: { motor?: ModoMotor } = {}) {
  const escena = usaEscena(motorModo);
  const politica = politicaDe(motorModo);
  const comoSeDibuja = useMemo(() => ({ v2: politica.baseV2 }), [politica]);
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
  const [modo, setModo] = useState<Modo>("claude");
  const [proveedores, setProveedores] = useState<ProveedoresIA | null>(null);
  /** Último error del motor de slides en vivo: se le muestra al speaker, no queda en un registro escondido. */
  const [errorMotor, setErrorMotor] = useState<string | null>(null);
  const compacto = useCompacto();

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

  /** Modo presentación: las slides en la pantalla que elija el speaker (P). */
  const [publico, setPublico] = useState<{ codigo: string | null; qr: boolean }>({ codigo: null, qr: false });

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
    calentarIA(motorModo); // deja la caché del prompt lista antes de la primera slide
    try {
      const guardado = localStorage.getItem("lg-brief");
      if (guardado) {
        const previo = BriefSchema.parse(JSON.parse(guardado));
        queueMicrotask(() => setBrief(previo));
      }
    } catch {}
  }, [motorModo]);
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
          puntosAlPedir: slide.puntos.length,
          piezas: [],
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

  /* ---------------- el 3D crece: cada idea que se suma es una pieza nueva ---------------- */
  const { crecer, cerrarPieza } = useMemo(() => {
    const guardar = (id: string, fn: (p: Pieza[]) => Pieza[]) => {
      const s = lienzoRef.current.slides[id];
      if (s) fijarLienzo(actualizarRica(lienzoRef.current, id, { piezas: fn(s.rica.piezas ?? []) }));
    };

    /** La pieza se vio bien (o no): si falló, el 3D queda como estaba. */
    function cerrarPieza(id: string, pieza: string, error?: string) {
      const s = lienzoRef.current.slides[id];
      if (!s?.rica.piezas?.some((p) => p.id === pieza && p.estado !== "fallo" && (error || p.estado === "probando"))) return;
      guardar(id, (ps) => ps.map((p) => (p.id === pieza ? { ...p, estado: error ? "fallo" : "lista" } : p)));
      log(`«${s.titulo}»: ${error ? `la pieza nueva falló (${error}); el 3D sigue igual` : "el 3D creció"}`, error ? "error" : "info");
    }

    async function crecer(id: string) {
      const slide = lienzoRef.current.slides[id];
      const clave = `pieza:${id}`;
      const puntos = slide ? puntosSinDibujar(slide) : [];
      if (!puntos.length || abortos.current.has(clave)) return;
      const control = new AbortController();
      abortos.current.set(clave, control);
      const { version, piezas = [] } = slide.rica;
      const pieza: Pieza = { id: `${id}-${version}-${piezas.length}`, codigo: "", hasta: slide.puntos.length, estado: "probando" };
      let error: string | undefined;
      try {
        pieza.codigo = await generarPieza(slide, puntos, briefRef.current, modoRef.current, control.signal);
      } catch (e) {
        error = (e as Error).message;
      }
      if (control.signal.aborted) return;
      abortos.current.delete(clave);
      if (lienzoRef.current.slides[id]?.rica.version !== version) return;
      guardar(id, (ps) => [...ps, pieza]);
      if (error) cerrarPieza(id, pieza.id, error);
      else setTimeout(() => {
        const sigue = lienzoRef.current.slides[id]?.rica.piezas?.some((p) => p.id === pieza.id && p.estado === "probando");
        if (sigue && !control.signal.aborted) cerrarPieza(id, pieza.id, "no llegó a dibujarse");
      }, ESPERA_PRUEBA_MS);
    }
    return { crecer, cerrarPieza };
  }, [fijarLienzo, log]);

  useEffect(() => {
    if (politica.ritmo && lienzo.actual) void crecer(lienzo.actual);
  }, [lienzo, crecer, politica]);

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
      } else if (d.tipo === "pieza-lista") cerrarPieza(id, d.detalle ?? "");
      else if (d.tipo === "pieza-error") {
        const [pieza, error = "error"] = (d.detalle ?? "").split("|");
        cerrarPieza(id, pieza, error);
      }
    };
    window.addEventListener("message", alMensaje);
    return () => window.removeEventListener("message", alMensaje);
  }, [cerrarPieza, fallarRica, fijarLienzo, log]);

  // Investigación grounded asíncrona (Velocidad 1.5): enriquece cada slide nueva con datos verificados.
  const invAbort = useRef<AbortController | null>(null);
  useEffect(() => () => invAbort.current?.abort(), []);

  const lanzarInvestigacion = useCallback(
    async (slide: Slide) => {
      if (modoRef.current === "simulado") return;
      if (slide.tipo === "historia" || slide.tipo === "opinion") return;
      invAbort.current?.abort();
      const ctrl = new AbortController();
      invAbort.current = ctrl;
      try {
        const res = await fetch("/api/investigar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            brief: briefRef.current,
            tema: slide.tema,
            tipo: slide.tipo,
            titulo: slide.titulo,
            idea: slide.idea,
            transcripcion: slide.transcripcion,
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || ctrl.signal.aborted) return;
        const datos = (await res.json()) as {
          enriquecer?: boolean;
          nota?: string;
          dato?: { valor: string; etiqueta: string } | null;
          fuente?: string;
          url?: string;
          ms?: number;
        };
        if (!datos.enriquecer || !datos.nota || !datos.fuente || ctrl.signal.aborted) return;
        fijarLienzo(
          aplicarInvestigacion(lienzoRef.current, slide.id, {
            nota: datos.nota,
            dato: datos.dato ?? null,
            fuente: datos.fuente,
            url: datos.url,
          }),
        );
        log(`«${slide.titulo}»: enriquecida con fuente ${datos.fuente} (${datos.ms ?? 0} ms)`);
      } catch {
        // Abortada o sin red: nunca frena ni rompe la slide base
      }
    },
    [fijarLienzo, log],
  );

  /* ---------------- director ---------------- */
  const [visual] = useState(crearVisual);
  const foto = useStore(visual, e=>e.foto);
  // El proyector ve lo mismo que el escenario del estudio: la escena del motor V2 si la hay, si no la slide.
  const presentacion = usePresentacion({
    lienzo,
    paleta: brief.paleta,
    parciales,
    vivo,
    codigo: publico.codigo,
    qr: publico.qr,
    baseV2: politica.baseV2,
    visual: foto.plano ? foto : null,
  });
  const [director] = useState(
    () =>
      new Director({
        modo: () => modoRef.current,
        brief: () => briefRef.current,
        lienzo: () => lienzoRef.current,
        escena: () => (escena ? visual.obtener().foto : undefined),
        motor: () => motorModo,
        politica: () => politica,
        aplicar: (l: Lectura, ventana: string, t: number,nuevo:string,seq:number) => {
          const previa = lienzoRef.current.actual ? lienzoRef.current.slides[lienzoRef.current.actual] : null;
          const r = aplicarLectura(lienzoRef.current, l, t, ventana, politica);
          // V1: toda «nueva» es una idea nueva. V2: la transición editorial distingue paginar
          // (misma idea, slide llena) de cerrar una idea o cambiar de tema.
          const transicion: Transicion =
            motorModo === "v2"
              ? clasificarTransicion({ efecto: r.efecto, previa, lectura: l, tMs: t, politica })
              : r.efecto === "nueva"
                ? "idea"
                : "continua";
          // En vivo: al cerrarse una idea se corta el reel de la anterior. Paginar nunca corta.
          if (r.efecto === "nueva" && previa && (motorModo !== "v2" || cierraIdea(transicion))) alNuevaIdea.current?.(previa.titulo);
          fijarLienzo(r.estado);
          const s = r.estado.actual ? r.estado.slides[r.estado.actual] : null;
          log(
            `· ${l.accion} · ${l.tipo} · rico ${l.visual_rico ? "sí" : "no"} · ${l.confianza.toFixed(2)} · racha ${s?.racha ?? 0}/${VENTANAS_SEGUIDAS}`,
          );
          if (r.efecto === "nueva" && s) {
            log(`Nueva slide: «${s.titulo}» (${l.tipo})`);
            void lanzarInvestigacion(s);
          }
          if (r.efecto === "ampliada" && s) log(`Crece «${s.titulo}»`);
          if (escena) {
            visual.despachar({
              tipo: "lectura", orden: l.visual, nuevo, nueva: r.efecto === "nueva", seq, epoch: visual.obtener().foto.epoch,
              ...(motorModo === "v2" ? { transicion } : {}),
            });
            if (visual.obtener().foto.plano) return;
          }
          if (r.pedirRica) void lanzarRica(r.pedirRica);
        },
        alMedir: (m) => {
          setErrorMotor(null);
          setUltima(m);
          setLatencias((l) => [...l.slice(-19), m.ms]);
        },
        alLog: (texto, tipo) => {
          log(texto, tipo);
          if (tipo === "error" && texto.startsWith("Director: ")) setErrorMotor(texto.slice("Director: ".length));
        },
      }),
  );

  /* ---------------- reproducción ---------------- */
  useEffect(()=>()=>director.reiniciar(),[director]);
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
    visual.despachar({tipo:"inicio"});
    abortos.current.forEach((a) => a.abort());
    abortos.current.clear();
    invAbort.current?.abort();
    espera.current.forEach((t) => clearTimeout(t));
    parcialesRef.current = {};
    setParciales({});
    fijarLienzo(lienzoVacio());
    setReproduciendo(false);
    setTMs(0);
    setUltima(null);
    setErrorMotor(null);
    setLatencias([]);
    setInteractiva(null);
    setSeguir(true);
  }, [director, fijarLienzo,visual]);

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
        const nuevos = await pedirTranscripcion(wav, "voz.wav", motorDeArchivo(motor), control.signal);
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

  /** Mesa · Micrófono con ElevenLabs en vivo: parciales al instante y frases con tiempos al director. */
  const [parcialMesa, setParcialMesa] = useState("");
  const [latenciaMesa, setLatenciaMesa] = useState<string | null>(null);
  const iniciarMicroElevenLabs = async () => {
    const control = new AbortController();
    sesion.current = control;
    setMicro("inicio");
    let stream: MediaStream | null = null;
    let voz: VozElevenLabs | null = null;
    const cerrar = () => {
      voz?.detener();
      stream?.getTracks().forEach((t) => t.stop());
      setParcialMesa("");
    };
    control.signal.addEventListener("abort", cerrar, { once: true });
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("El micrófono requiere HTTPS o localhost.");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (control.signal.aborted) return cerrar();
      reiniciar();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
      setArchivoAudio(null);
      setSegmentos(null);
      setLatenciaMesa(null);
      setFuente("Micrófono · ElevenLabs en vivo");
      const lista: Segmento[] = [];
      const t0 = performance.now();
      const finalizar = (error?: string) => {
        control.abort();
        director.terminar();
        setMicro("inactivo");
        log(error ? `ElevenLabs en vivo: ${error}` : "Micrófono detenido", error ? "error" : "info");
      };
      voz = new VozElevenLabs(
        `mesa-${Date.now()}`,
        stream,
        t0,
        {
          alParcial: setParcialMesa,
          alFinal: (seg) => {
            lista.push(seg);
            director.recibir(seg);
            setTMs(seg.endMs);
            setSegmentos([...lista]);
          },
          alFalla: (motivo) => finalizar(motivo),
          alLatencia: (l) => setLatenciaMesa(textoLatencia(l)),
          alLog: log,
        },
        { idioma: "es", glosario: brief.glosario, tema: brief.contexto },
      );
      voz.iniciar();
      detenerMicro.current = () => finalizar();
      setMicro("activo");
    } catch (error) {
      if (!control.signal.aborted) {
        control.abort();
        setMicro("inactivo");
        log("Micrófono: " + (error as Error).message, "error");
      }
    }
  };

  const alternarMicro = () => {
    if (micro === "inicio") {
      sesion.current?.abort();
      setMicro("inactivo");
    } else if (micro === "activo") {
      setMicro("fin");
      detenerMicro.current();
    } else if (motor === "elevenlabs-vivo") void iniciarMicroElevenLabs();
    else void iniciarMicro();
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
      const segs = segmentosDesdeJson(JSON.parse(await f.text()));
      if (!segs.length) throw new Error("no trae texto para reproducir (esperaba segmentos con «text» o «summary»)");
      cargarTranscripcion(segs, f.name);
      log(`JSON cargado: ${segs.length} segmentos · ${Math.round((segs.at(-1)?.endMs ?? 0) / 1000)} s. Tocá «Reproducir».`);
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
          const s = await pedirTranscripcion(tramo.wav, `tramo-${i + 1}.wav`, motorDeArchivo(motor));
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
    if (parcialMesa) return parcialMesa;
    if (!segmentos) return null;
    const seg = segmentos.find((s) => s.startMs <= tMs && tMs <= s.endMs + 600);
    if (!seg) return null;
    const palabras = palabrasDe(seg).filter((p) => p.startMs <= tMs);
    return palabras.slice(-14).map((p) => p.w).join(" ");
  }, [segmentos, tMs, parcialMesa]);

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
        <div className={`absolute inset-x-0 ${vivo ? "lg-escenario" : ""}`} style={vivo ? zonaEscenario(compacto) : { top: 0, bottom: 0 }}>
          <PoliticaVisual.Provider value={comoSeDibuja}>
            {/* Una slide fijada también tiene prioridad sobre la escena en vivo del motor V2. */}
            {foto.plano && (vivo || paneles) && !presentacion.fijada ? (
              <EscenarioVisual foto={foto} pausa={!vivo && !enVivo && !reproduciendo && Boolean(segmentos)}/>
            ) : vivo ? (
              <Proyeccion estado={presentacion.lienzoProyectado} paleta={brief.paleta} parciales={parciales} fuenteLista={fuenteLista} margen={compacto ? 8 : undefined} />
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
          </PoliticaVisual.Provider>
        </div>

        <PanelEnVivo
          director={director}
          foto={foto.epoch && escena ? foto : undefined}
          registrarCorte={registrarCorte}
          alIniciar={reiniciar}
          alCambiarVivo={setVivo}
          alHerramientas={() => setPaneles((v) => !v)}
          mesaAbierta={paneles}
          modo={modo}
          contexto={brief.contexto}
          alCambiarContexto={(contexto) => setBrief((b) => ({ ...b, contexto }))}
          latenciaMs={ultima?.ms ?? null}
          vozServidor={proveedores?.voz?.servidor ?? true}
          vozTiempoReal={proveedores?.voz?.tiempoReal ?? false}
          glosario={brief.glosario}
          errorMotor={errorMotor}
          slides={lienzo.orden.length}
          lienzo={lienzo}
          parciales={parciales}
          paleta={brief.paleta}
          log={log}
          presentacion={presentacion}
          alPublico={setPublico}
        />

        {/* Subtítulos del audio de prueba (en vivo los muestra el estudio). */}
        {subtitulo && !vivo && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 max-w-[64%] -translate-x-1/2 rounded-2xl bg-noche/80 px-5 py-3 text-center text-xl leading-snug backdrop-blur">
            {subtitulo}
          </div>
        )}
      </main>

      {presentacion.eligiendo && <ElegirPantalla presentacion={presentacion} />}
      {/* Presentando en esta pantalla: la proyección tapa el estudio, que sigue escuchando debajo. Esc sale. */}
      {presentacion.destino?.tipo === "aqui" && (
        <div className="fixed inset-0 z-[90]">
          <Proyectada
            lienzo={presentacion.lienzoProyectado}
            paleta={brief.paleta}
            parciales={parciales}
            fuenteLista={fuenteLista}
            codigo={publico.codigo}
            qr={publico.qr}
            vivo={vivo}
            baseV2={politica.baseV2}
            visual={presentacion.fijada ? null : foto.plano ? foto : null}
          />
        </div>
      )}

      {/* Mesa de pruebas del motor (Juan): cajón lateral, nunca encima de la experiencia. */}
      <MesaPruebas
        abierta={paneles}
        alCerrar={() => setPaneles(false)}
        fuente={fuente}
        segmentos={segmentos ? segmentos.length : null}
        duracionMs={duracion}
        audio={archivoAudio ? { nombre: archivoAudio.name, mb: archivoAudio.size / 1024 / 1024 } : null}
        motor={motor}
        alMotor={setMotor}
        transcribiendo={transcribiendo}
        micro={micro}
        latenciaVoz={latenciaMesa}
        alDemo={usarDemo}
        alAudio={alElegirAudio}
        alJson={alElegirJson}
        alTranscribir={transcribir}
        alMicro={alternarMicro}
        alDescargar={descargarTranscripcion}
        tMs={tMs}
        reproduciendo={reproduciendo}
        velocidad={velocidad}
        alPlay={alternarPlay}
        alReiniciar={reiniciar}
        alVelocidad={(v) => {
          setVelocidad(v);
          reproductorRef.current?.setVelocidad(v);
        }}
        modo={modo}
        alModo={elegirModo}
        proveedores={proveedores}
        seguir={seguir}
        alSeguir={() => {
          setSeguir(true);
          setInteractiva(null);
        }}
        alVerTodo={() => {
          setSeguir(false);
          setVerTodo((n) => n + 1);
        }}
        brief={brief}
        alBrief={setBrief}
        ultima={ultima}
        promedioMs={promedio}
        slides={lienzo.orden.length}
        racha={actual ? actual.racha : null}
        metricas={metricas}
        logs={logs}
      />
    </div>
  );
}
