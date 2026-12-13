"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import type { Brief } from "@/lib/brief";
import type { Director, Modo } from "@/lib/director";
import type { EstadoLienzo } from "@/lib/lienzo";
import type { FotoVisual } from "@/core/dominio/visual";
import { anunciarCharla, Emisor, nuevoCodigo, publicoDisponible } from "@/lib/publico";
import { crearCronista, tituloInicial } from "@/core";
import { azarDelSistema, crearRepositorioSupabase, miniaturaDeVideo, relojDelSistema } from "@/core/adaptadores";
import { vozEnPreparacion } from "@/core/dominio/escucha";
import { useStore } from "@/core/react";
import { useCuenta } from "@/lib/db/cuenta";
import { htmlBase } from "@/lib/documento";
import { Escucha, esMovil, type VistaEscucha } from "@/lib/escucha";
import { precalentarCaras } from "@/lib/reel/caras";
import { formatoReel } from "@/lib/reel/formato";
import { Grabador, reconocimientoDisponible, type ReelVivo } from "@/lib/vivo";
import { limpiarPortadas, pedirPortada } from "@/lib/portadas";
import { FuenteCamara } from "@/lib/camara/fuente";
import { BandejaReels, type Subida } from "./estudio/BandejaReels";
import { Cierre } from "./estudio/Cierre";
import { Atras, Isotipo, seg, type Conexion } from "./estudio/comun";
import { Escenario } from "./estudio/Escenario";
import { PanelCamaraCelular } from "./estudio/PanelCamaraCelular";
import { useCamaraCelular } from "./estudio/useCamaraCelular";
import type { Presentacion } from "./presentacion/usePresentacion";
import { useCompacto, zonaEscenario } from "./estudio/pantalla";
import { Preparacion, type Permiso } from "./estudio/Preparacion";
import { PanelPublico } from "./PanelPublico";
import { CarrilRapido } from "./rapido";
import { OndaVoz } from "./estudio/OndaVoz";

type Props = {
  /** Mundo visual de la escena viva (solo /vivo?escena=1): se proyecta y viaja a los celulares. */
  foto?: FotoVisual;
  director: Director;
  /** Registra qué hacer cuando el motor cierra una idea (lectura «nueva»): cortar un reel. */
  registrarCorte: (fn: ((tituloAnterior: string) => void) | null) => void;
  alIniciar: () => void;
  alCambiarVivo: (vivo: boolean) => void;
  alHerramientas: () => void;
  /** La mesa de pruebas está abierta: en la preparación se muestra el tablero (ensayo). */
  mesaAbierta: boolean;
  modo: Modo;
  contexto: string;
  alCambiarContexto: (t: string) => void;
  latenciaMs: number | null;
  slides: number;
  /** Para emitirle el tablero al público (celulares por QR). */
  lienzo: EstadoLienzo;
  /** Código que el artista va escribiendo, por slide: viaja al público por deltas para el dibujo progresivo. */
  parciales?: Record<string, string>;
  paleta: Brief["paleta"];
  /** El servidor puede transcribir (hay clave): camino de los celulares y respaldo del navegador. */
  vozServidor: boolean;
  /** El servidor emite tokens de ElevenLabs en vivo: primer motor de voz en todos lados. */
  vozTiempoReal: boolean;
  /** Glosario del brief: keyterms para ElevenLabs en vivo. */
  glosario: string[];
  /** Último error del motor de slides, o null si la última lectura salió bien. */
  errorMotor: string | null;
  log: (texto: string, tipo?: "info" | "error") => void;
  /** Modo presentación (lo maneja el Prototipo, que tiene el tablero). */
  presentacion: Presentacion;
  /** Lo que la proyección necesita del estudio: el código de la charla y si el QR está abierto. */
  alPublico: (info: { codigo: string | null; qr: boolean }) => void;
};

type Dispositivo = { id: string; nombre: string };
/** Cuadro pedido a la cámara. Es «ideal»: cada dispositivo entrega lo más parecido que tiene. */
const CUADRO = { width: { ideal: 1280 }, height: { ideal: 720 } };
/**
 * En escritorio se pide más: el reel recorta una franja vertical del cuadro horizontal, y de
 * 1080 de alto sale un reel nítido (de 720 queda inflado). Si la cámara no llega, da lo que tiene.
 */
const CUADRO_PC = { width: { ideal: 1920 }, height: { ideal: 1080 } };
const cuadro = () => (esMovil() ? CUADRO : CUADRO_PC);
type Fase = "preparacion" | "vivo" | "cierre";

const sinSuscripcion = () => () => {};

/**
 * Estudio del speaker en tres momentos:
 * - Preparación: verse, oírse, motor y público listos, una sola acción.
 * - En vivo («Tablero total»): el tablero manda; cámara chica, subtítulos y carriles.
 * - Cierre: duración, ideas, reels y el link público.
 */
export function PanelEnVivo(p: Props) {
  const { director, registrarCorte, alIniciar, alCambiarVivo, log } = p;
  /** Lo que sale: video de la fuente elegida (PC o celular) + audio. Lo arma `FuenteCamara`. */
  const stream = useRef<MediaStream | null>(null);
  /** Cámara y micrófono de esta compu. */
  const local = useRef<MediaStream | null>(null);
  const [fuente] = useState(() => new FuenteCamara());
  const videos = useRef(new Set<HTMLVideoElement>());
  const sub = useRef<Escucha | null>(null);
  const grab = useRef<Grabador | null>(null);
  const inicio = useRef(0);
  const analizador = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  /** El analizador del micrófono, para la onda de voz de la apertura (lee sin re-renderizar). */
  const onda = useRef<AnalyserNode | null>(null);
  const leerOnda = useCallback(() => onda.current, []);
  const emisor = useRef<Emisor | null>(null);
  const dejarDeAnunciar = useRef<() => void>(() => {});
  const ultimaFraseRef = useRef("");
  const faseRef = useRef<Fase>("preparacion");
  const frenteRef = useRef<"user" | "environment">("user");
  const inicioRica = useRef(new Map<string, number>());
  const lienzoRef = useRef(p.lienzo);

  const [fase, setFase] = useState<Fase>("preparacion");
  const [permiso, setPermiso] = useState<Permiso>("pendiente");
  const [errorPermiso, setErrorPermiso] = useState("");
  const [camaras, setCamaras] = useState<Dispositivo[]>([]);
  const [mics, setMics] = useState<Dispositivo[]>([]);
  const [camara, setCamara] = useState("");
  const [mic, setMic] = useState("");
  const [nivel, setNivel] = useState(0);
  const [oido, setOido] = useState(false);
  const [parcial, setParcial] = useState("");
  const [ultimaFrase, setUltimaFrase] = useState("");
  /** Carril rápido: toda la charla confirmada, cuándo llegó el último texto y su latencia. */
  const [charla, setCharla] = useState("");
  const [marca, setMarca] = useState(0);
  const [rapidoMs, setRapidoMs] = useState<number | null>(null);
  const [focoRapido, setFocoRapido] = useState<string | null>(null);
  const [reels, setReels] = useState<ReelVivo[]>([]);
  const [subidas, setSubidas] = useState<Record<string, Subida>>({});
  const [aviso, setAviso] = useState<ReelVivo | null>(null);
  const [bandeja, setBandeja] = useState(false);
  const [ahora, setAhora] = useState(0);
  const [inicioVivo, setInicioVivo] = useState(0);
  const [carril, setCarril] = useState({ texto: "En espera", activo: false });
  const [duracion, setDuracion] = useState(0);
  const [sesion, setSesion] = useState(0);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [conexion, setConexion] = useState<Conexion>("apagado");
  const [verPublico, setVerPublico] = useState(false);
  const [verTablero, setVerTablero] = useState(false);
  const [cortandoUltimo, setCortandoUltimo] = useState(false);
  const [voz, setVoz] = useState<VistaEscucha | null>(null);
  /** Cámara frontal o trasera (celulares) y cómo viene el cuadro. */
  const [frente, setFrente] = useState<"user" | "environment">("user");
  const [girando, setGirando] = useState(false);
  const [espejo, setEspejo] = useState(true);
  const [cuadroRetrato, setCuadroRetrato] = useState(false);
  // Con cuenta, la charla queda guardada mientras pasa (src/core/charlas/cronista.ts).
  const cuenta = useCuenta();
  const [cronista] = useState(() =>
    crearCronista({
      repositorio: crearRepositorioSupabase(),
      reloj: relojDelSistema,
      azar: azarDelSistema,
      // La base guardada va «quieta»: sin el anillo de «generando».
      dibujarBase: (s) => htmlBase({ ...s, rica: { ...s.rica, estado: "no" } }, true),
      miniatura: miniaturaDeVideo,
    }),
  );
  const guardado = useStore(cronista.store, estadoEntero);
  const compacto = useCompacto();
  const movil = useSyncExternalStore(sinSuscripcion, esMovil, () => false);
  // En el servidor no se sabe; en el navegador se lee una vez (sin desfasaje de hidratación).
  const conReconocimiento = useSyncExternalStore(sinSuscripcion, reconocimientoDisponible, () => true);
  /** Por dónde se va a transcribir en este dispositivo (ver src/core/dominio/escucha.ts). */
  // La voz es una capacidad, no una condición: con cámara y micrófono siempre se sale en vivo.
  const prepVoz = vozEnPreparacion({ conCamara: permiso === "concedido", movil, reconocimiento: conReconocimiento, servidor: p.vozServidor, tiempoReal: p.vozTiempoReal });
  const transcripcion = prepVoz.motor;
  /** El brief puede cambiar durante la preparación: la escucha lo lee al arrancar. */
  const briefVoz = useRef({ glosario: p.glosario, tema: p.contexto });
  useEffect(() => void (briefVoz.current = { glosario: p.glosario, tema: p.contexto }), [p.glosario, p.contexto]);
  useEffect(() => void (faseRef.current = fase), [fase]);
  const celular = useCamaraCelular({ fuente, enVivo: fase === "vivo", log });

  /* ---------------- cámara y micrófono ---------------- */

  /** Todo <video> del estudio se engancha solo al stream (preparación, vivo, ensayo). */
  const adjuntar = useCallback((el: HTMLVideoElement | null) => {
    if (!el) return;
    videos.current.add(el);
    if (stream.current && el.srcObject !== stream.current) el.srcObject = stream.current;
    // El cuadro real manda: en un celular en vertical la cámara entrega 720×1280.
    const medirCuadro = () => el.videoWidth > 0 && setCuadroRetrato(el.videoHeight > el.videoWidth);
    el.addEventListener("loadedmetadata", medirCuadro);
    el.addEventListener("resize", medirCuadro);
    medirCuadro();
    return () => {
      el.removeEventListener("loadedmetadata", medirCuadro);
      el.removeEventListener("resize", medirCuadro);
      videos.current.delete(el);
    };
  }, []);

  /** Espejo solo si la cámara mira al speaker (la trasera se ve como es). */
  const leerEspejo = useCallback((s: MediaStream, pedido: "user" | "environment") => {
    const real = s.getVideoTracks()[0]?.getSettings().facingMode;
    setEspejo(real ? real === "user" : esMovil() ? pedido === "user" : true);
  }, []);

  const medir = useCallback((s: MediaStream) => {
    if (analizador.current) {
      cancelAnimationFrame(analizador.current.raf);
      void analizador.current.ctx.close();
    }
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    an.smoothingTimeConstant = 0.72;
    ctx.createMediaStreamSource(s).connect(an);
    onda.current = an;
    const datos = new Uint8Array(an.fftSize);
    const estado = { ctx, raf: 0 };
    let ultimo = 0;
    const ciclo = (t: number) => {
      // En vivo el medidor no se ve: no hace falta re-renderizar 60 veces por segundo.
      const enVivo = faseRef.current === "vivo";
      if ((faseRef.current === "preparacion" || enVivo) && t - ultimo > (enVivo ? 100 : 60) && ctx.state === "running") {
        ultimo = t;
        an.getByteTimeDomainData(datos);
        let pico = 0;
        for (const v of datos) pico = Math.max(pico, Math.abs(v - 128));
        const nivel = Math.min(1, pico / 64);
        // En vivo el medidor alimenta al vigía de la voz, sin re-renderizar nada.
        if (enVivo) sub.current?.nivel(nivel);
        else {
          setNivel(nivel);
          if (nivel > 0.06) setOido(true);
        }
      }
      estado.raf = requestAnimationFrame(ciclo);
    };
    estado.raf = requestAnimationFrame(ciclo);
    analizador.current = estado;
  }, []);

  const conectar = useCallback(
    async (cam = camara, m = mic) => {
      setPermiso((s) => (s === "concedido" ? s : "pidiendo"));
      try {
        local.current?.getTracks().forEach((t) => t.stop());
        const s = await navigator.mediaDevices.getUserMedia({
          // En celular el cuadro llega girado solo (720×1280 en vertical): no se fuerza la proporción.
          video: cam ? { deviceId: { exact: cam }, ...cuadro() } : { facingMode: { ideal: frente }, ...cuadro() },
          audio: m ? { deviceId: { exact: m } } : true,
        });
        local.current = s;
        fuente.ponerLocal(s);
        setPermiso("concedido");
        // Espejo y medidor los aplica la suscripción a la fuente (local o celular).
        precalentarCaras();
        const todos = await navigator.mediaDevices.enumerateDevices();
        const nombre = (d: MediaDeviceInfo, i: number, base: string) => ({ id: d.deviceId, nombre: d.label || `${base} ${i + 1}` });
        setCamaras(todos.filter((d) => d.kind === "videoinput").map((d, i) => nombre(d, i, "Cámara")));
        setMics(todos.filter((d) => d.kind === "audioinput").map((d, i) => nombre(d, i, "Micrófono")));
      } catch (e) {
        const err = e as DOMException;
        if (err.name === "NotAllowedError" || err.name === "SecurityError") setPermiso("denegado");
        else if (err.name === "NotFoundError" || err.name === "OverconstrainedError") setPermiso("sin-dispositivo");
        else {
          setPermiso("error");
          setErrorPermiso(err.message);
        }
        log(`No pude abrir la cámara o el micrófono: ${err.message}`, "error");
      }
    },
    [camara, mic, frente, fuente, log],
  );

  /**
   * Cambió la fuente (permiso recién dado, otra cámara, celular conectado o caído): la vista
   * previa, el medidor, la transcripción y el grabador siguen con el stream nuevo sin enterarse
   * de dónde viene. El reel en curso se cierra y arranca otro.
   */
  useEffect(
    () =>
      fuente.suscribir((c) => {
        stream.current = c.stream;
        videos.current.forEach((v) => (v.srcObject = c.stream));
        if (!c.stream) return;
        // La cámara del celular nunca se espeja: no es un espejo, es otra mirada.
        if (c.origen === "celular") setEspejo(false);
        else if (local.current) leerEspejo(local.current, frenteRef.current);
        if (c.cambioAudio) {
          medir(c.stream);
          if (faseRef.current === "vivo") {
            void analizador.current?.ctx.resume();
            sub.current?.reengancharAudio();
          }
        }
        grab.current?.cambiarStream(c.stream);
      }),
    [fuente, leerEspejo, medir],
  );

  /**
   * Frontal ↔ trasera. Solo se cambia el video: el micrófono sigue abierto, así que ni la
   * transcripción ni el medidor se enteran. En vivo, el reel sigue con la cámara nueva.
   */
  const girar = useCallback(async () => {
    const actual = local.current;
    if (!actual || girando) return;
    const nuevo: "user" | "environment" = frente === "user" ? "environment" : "user";
    setGirando(true);
    // Un celular no abre dos cámaras a la vez: primero se suelta la que está.
    actual.getVideoTracks().forEach((t) => t.stop());
    const abrir = (lado: "user" | "environment") => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: lado }, ...cuadro() } });
    try {
      let lado: "user" | "environment" = nuevo;
      let video: MediaStream;
      try {
        video = await abrir(nuevo);
      } catch {
        lado = frente;
        video = await abrir(frente);
        log("No pude abrir la otra cámara: sigo con la misma.", "error");
      }
      const s = new MediaStream([...video.getVideoTracks(), ...actual.getAudioTracks()]);
      frenteRef.current = lado;
      setFrente(lado);
      setCamara("");
      local.current = s;
      fuente.ponerLocal(s);
    } catch (e) {
      log(`Me quedé sin cámara: ${(e as Error).message}`, "error");
    } finally {
      setGirando(false);
    }
  }, [frente, girando, fuente, log]);

  // Si el permiso ya estaba dado, la cámara se prende sola; si estaba bloqueado, se avisa.
  useEffect(() => {
    let vigente = true;
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((r) => {
        if (!vigente) return;
        if (r.state === "granted") void conectar();
        else if (r.state === "denied") setPermiso("denegado");
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- sesión pública: el código existe desde la preparación ---------------- */
  useEffect(() => {
    const cod = nuevoCodigo();
    // El código se genera en el navegador (en el servidor daría otro y no hidrata).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCodigo(cod);
    if (!publicoDisponible) return;
    const em = new Emisor(cod, setConexion);
    em.estado({ vivo: false, inicio: null });
    emisor.current = em;
    return () => {
      em.cerrar();
      if (emisor.current === em) emisor.current = null;
      setConexion("apagado");
    };
  }, [sesion]);

  const { alPublico } = p;
  useEffect(() => alPublico({ codigo: publicoDisponible ? codigo : null, qr: verPublico }), [alPublico, codigo, verPublico]);

  /* ---------------- reloj y carriles ---------------- */
  useEffect(() => void (lienzoRef.current = p.lienzo), [p.lienzo]);

  // Un solo pulso de medio segundo mueve el reloj y el carril rico.
  useEffect(() => {
    if (fase !== "vivo") return;
    const id = setInterval(() => {
      const t = performance.now();
      setAhora(t);
      setCarril(carrilRico(lienzoRef.current, inicioRica.current, t));
    }, 500);
    return () => clearInterval(id);
  }, [fase]);
  const segundos = fase === "vivo" ? Math.max(0, Math.floor((ahora - inicioVivo) / 1000)) : duracion;

  // El tablero viaja al público cada vez que cambia (con freno dentro del emisor).
  useEffect(() => {
    if (fase === "vivo") emisor.current?.tablero(p.lienzo, p.paleta, p.parciales);
  }, [fase, p.lienzo, p.paleta, p.parciales]);

  // Con la escena viva (/vivo?escena=1) el mundo 3D/SVG viaja aparte, numerado como el tablero.
  useEffect(() => {
    if (fase === "vivo") emisor.current?.visual(p.foto ?? null);
  }, [fase, p.foto]);

  // El título de la idea que empieza se quema arriba del reel un par de segundos.
  const ideaActual = p.lienzo.actual ? (p.lienzo.slides[p.lienzo.actual]?.titulo ?? "") : "";
  useEffect(() => {
    if (fase === "vivo" && ideaActual) grab.current?.titular(ideaActual);
  }, [fase, ideaActual]);

  // Y se guarda en la cuenta: slides nuevas, las que crecen y las interactivas que quedan listas.
  useEffect(() => {
    if (fase !== "preparacion") cronista.tablero(p.lienzo);
  }, [fase, p.lienzo, cronista]);

  // «Reel listo» se va solo.
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const abrirCelular = useEffectEvent(() => (celular.abierto ? celular.cerrar() : celular.abrir()));
  // Atajos: Q = QR, R = reels, C = cámara del celular. (H = mesa de pruebas la maneja el Prototipo.)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const k = e.key.toLowerCase();
      if (k === "q" && fase !== "cierre") setVerPublico((v) => !v);
      if (k === "r" && fase === "vivo") setBandeja((v) => !v);
      if (k === "c" && fase !== "cierre" && !compacto) abrirCelular();
      if (e.key === "Escape") setBandeja(false);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [fase, compacto]);

  useEffect(
    () => () => {
      dejarDeAnunciar.current();
      sub.current?.detener();
      grab.current?.detener();
      local.current?.getTracks().forEach((t) => t.stop());
      if (analizador.current) cancelAnimationFrame(analizador.current.raf);
      // Salir de la página en plena charla la da por terminada: no queda «en vivo» para siempre.
      cronista.reiniciar();
      if (faseRef.current === "vivo") {
        try {
          localStorage.removeItem("lg-charla-vivo");
        } catch {}
      }
    },
    [cronista],
  );

  /* ---------------- iniciar y terminar ---------------- */
  const iniciar = () => {
    // Nunca en silencio: si falta algo, el speaker lo ve en el registro.
    if (!stream.current || !codigo) return log(`No pude salir en vivo: ${!stream.current ? "la cámara todavía no está lista" : "falta el código de sala"}. Reintentá.`, "error");
    alIniciar();
    director.reiniciar();
    // Apertura: el «de qué vas a hablar» arma la primera slide sin esperar la voz.
    director.abrir(p.contexto ?? "");
    inicio.current = performance.now();
    setAhora(inicio.current);
    setInicioVivo(inicio.current);
    setCarril({ texto: "En espera", activo: false });
    inicioRica.current.clear();
    emisor.current?.estado({ vivo: true, inicio: Date.now() });
    dejarDeAnunciar.current();
    dejarDeAnunciar.current = anunciarCharla(codigo, () => ultimaFraseRef.current);
    try {
      localStorage.setItem("lg-charla-vivo", codigo);
    } catch {}
    if (cuenta.estado === "activa") cronista.empezar({ codigo, speakerId: cuenta.id, titulo: tituloInicial(p.contexto), paleta: p.paleta });
    ultimaFraseRef.current = "";
    setUltimaFrase("");
    setParcial("");
    setCharla("");
    setRapidoMs(null);
    setVoz(null);
    // El toque de «Salir en vivo» despierta el audio: en celulares arranca suspendido.
    void analizador.current?.ctx.resume();
    const s = new Escucha(
      `vivo-${Date.now()}`,
      { stream: () => stream.current, servidor: p.vozServidor, tiempoReal: p.vozTiempoReal, contexto: () => briefVoz.current },
      {
      alParcial: (t) => {
        setParcial(t);
        if (t === "…") return; // tramo en camino al servidor: no es texto todavía
        grab.current?.parcial(t);
        setMarca(performance.now());
        emisor.current?.subtitulo({ parcial: t, final: ultimaFraseRef.current });
      },
      alFinal: (sg) => {
        setUltimaFrase(sg.text);
        setCharla((c) => (c ? `${c} ${sg.text}` : sg.text));
        setMarca(performance.now());
        ultimaFraseRef.current = sg.text;
        emisor.current?.subtitulo({ parcial: "", final: sg.text });
        grab.current?.anotar(sg.text, sg);
        director.recibir(sg);
      },
      alEstado: setVoz,
      alLog: log,
      },
    );
    const g = new Grabador(stream.current, (r) => {
      setReels((rs) => [r, ...rs]);
      if (faseRef.current === "vivo") setAviso(r);
      else setCortandoUltimo(false);
      log(`Reel cortado: «${r.titulo}» (${Math.round(r.duracionMs / 1000)} s)`);
      // Portada con IA en segundo plano: no frena la subida; si falla, queda el cuadro.
      void pedirPortada(r, { codigo: emisor.current?.codigo });
      // Se sube el video y se le avisa al público. Con cuenta va a la carpeta de la charla y queda
      // guardado para revisar; sin cuenta (o si eso falla), por el camino del vivo. Si no sube, queda solo acá.
      const em = emisor.current;
      if (!em && !cronista.activo()) return;
      setSubidas((m) => ({ ...m, [r.id]: "subiendo" }));
      const subir = async () => (await cronista.reel(r, r.blob)) ?? (em ? await em.subirReel(r.blob, r.id, r.tipo) : null);
      void subir().then((url) => {
        setSubidas((m) => ({ ...m, [r.id]: url ? "publicado" : "local" }));
        if (url) em?.reel({ id: r.id, titulo: r.titulo, url, duracionMs: r.duracionMs, texto: r.texto });
        else log(`El reel «${r.titulo}» no se pudo subir para el público`, "error");
      });
    }, {
      liviano: esMovil(),
      formato: formatoReel,
      // La slide de la idea en curso, para el reel «educativo» (arriba el speaker, abajo la slide).
      slide: () => {
        const l = lienzoRef.current;
        const sl = l.actual ? l.slides[l.actual] : null;
        if (!sl) return null;
        return { id: sl.id, clase: sl.rica.estado === "lista" ? "rica" : "base", tema: sl.tema, tipo: sl.tipo, titulo: sl.titulo, idea: sl.idea, puntos: sl.puntos ?? [] };
      },
    });
    s.iniciar(inicio.current);
    g.iniciar();
    sub.current = s;
    grab.current = g;
    registrarCorte((titulo) => grab.current?.cortar(titulo));
    setFase("vivo");
    alCambiarVivo(true);
  };

  const terminar = () => {
    const segundosDeCharla = Math.floor((performance.now() - inicio.current) / 1000);
    setDuracion(segundosDeCharla);
    void cronista.terminar({ duracionS: segundosDeCharla });
    sub.current?.detener();
    setCortandoUltimo(true);
    setTimeout(() => setCortandoUltimo(false), 4000);
    grab.current?.detener("Cierre de la charla");
    director.terminar();
    registrarCorte(null);
    emisor.current?.estado({ vivo: false, inicio: null });
    dejarDeAnunciar.current();
    dejarDeAnunciar.current = () => {};
    try {
      localStorage.removeItem("lg-charla-vivo");
    } catch {}
    setBandeja(false);
    setAviso(null);
    setVerPublico(false);
    setParcial("");
    setFase("cierre");
    alCambiarVivo(false);
  };

  const nuevaCharla = () => {
    cronista.reiniciar();
    reels.forEach((r) => {
      URL.revokeObjectURL(r.url);
      if (r.miniatura) URL.revokeObjectURL(r.miniatura);
    });
    setReels([]);
    setSubidas({});
    limpiarPortadas();
    setVerTablero(false);
    setUltimaFrase("");
    setDuracion(0);
    setSesion((n) => n + 1);
    setFase("preparacion");
  };

  /* ---------------- render ---------------- */
  const qr = verPublico && (
    <PanelPublico codigo={codigo} conexion={publicoDisponible ? conexion : "apagado"} alCerrar={() => setVerPublico(false)} />
  );
  // El QR privado del speaker vive solo acá, en el estudio: nunca en el panel del público,
  // en /vivo/qr ni en lo que se emite. Con el QR del público abierto, este no se muestra.
  const camaraCelular = !verPublico && (
    <>
      {celular.abierto && <PanelCamaraCelular celular={celular} enVivo={fase === "vivo"} transcripcion={transcripcion} />}
      {celular.aviso && !celular.abierto && (
        <p
          role="status"
          data-aviso-celular
          className="glass-oscuro pointer-events-none absolute top-[76px] left-1/2 z-[65] max-w-[min(560px,90%)] -translate-x-1/2 rounded-full px-5 py-2.5 text-center text-[14px] text-tinta"
        >
          {celular.aviso}
        </p>
      )}
    </>
  );
  /** Lo que la preparación y el escenario muestran del celular (solo en escritorio). */
  const botonCelular = compacto
    ? undefined
    : {
        texto: celular.vista.fase === "apagada" || celular.vista.fase === "vencido" || celular.vista.fase === "error" ? null : celular.vista.texto,
        activa: celular.origen === "celular",
        atencion: celular.vista.fase === "por-confirmar" || celular.vista.fase === "reintentando" || celular.vista.fase === "caida",
        alAbrir: celular.abrir,
      };

  if (fase === "preparacion") {
    if (p.mesaAbierta) {
      // Ensayo: la mesa de pruebas trabaja sobre el tablero, así que la preparación se corre.
      return (
        <div className="glass-oscuro absolute top-[calc(env(safe-area-inset-top,0px)+12px)] left-3 z-30 flex h-11 max-w-[calc(100%-24px)] items-center gap-3 rounded-full pr-2 pl-3 md:top-5 md:left-5">
          <Isotipo />
          <span className="text-[15px] font-medium tracking-[-0.02em]">Ensayo del motor</span>
          <button type="button" onClick={p.alHerramientas} className="flex h-8 items-center gap-2 rounded-full bg-white/8 px-3 text-[13px] text-tinta-2 hover:text-tinta">
            <Atras size={15} />
            Volver a la preparación
          </button>
        </div>
      );
    }
    return (
      <>
        <Preparacion
          video={adjuntar}
          compacto={compacto}
          espejo={espejo}
          retrato={cuadroRetrato || compacto}
          alGirar={movil ? () => void girar() : undefined}
          girando={girando}
          frente={frente}
          transcripcion={transcripcion}
          faltaVoz={prepVoz.falta}
          puedeSalir={prepVoz.puedeSalir}
          permiso={permiso}
          errorPermiso={errorPermiso}
          alPermitir={() => void conectar()}
          camaras={camaras}
          mics={mics}
          camara={camara}
          mic={mic}
          alCambiarCamara={(id) => {
            setCamara(id);
            void conectar(id, mic);
          }}
          alCambiarMic={(id) => {
            setMic(id);
            void conectar(camara, id);
          }}
          nivel={nivel}
          oido={oido}
          modo={p.modo}
          publicoActivo={publicoDisponible}
          codigo={codigo}
          conexion={conexion}
          alProyectar={() => setVerPublico(true)}
          presentando={nombreDestino(p.presentacion)}
          alPresentar={() => p.presentacion.elegir(true)}
          contexto={p.contexto}
          alCambiarContexto={p.alCambiarContexto}
          alIniciar={iniciar}
          alMesa={p.alHerramientas}
          celular={botonCelular}
        />
        {qr}
        {camaraCelular}
      </>
    );
  }

  if (fase === "cierre") {
    const temas = p.lienzo.orden.map((id) => ({ id, titulo: p.lienzo.slides[id].titulo, rica: p.lienzo.slides[id].rica.estado === "lista" }));
    if (verTablero) {
      return (
        <div className="glass-oscuro absolute top-[calc(env(safe-area-inset-top,0px)+12px)] left-3 z-30 flex h-11 max-w-[calc(100%-24px)] items-center gap-3 rounded-full pr-2 pl-3 md:top-5 md:left-5">
          <Isotipo />
          <span className="dato text-tinta-2">Charla terminada</span>
          <button type="button" onClick={() => setVerTablero(false)} className="flex h-8 items-center gap-2 rounded-full bg-white/10 px-3 text-[13px] text-tinta hover:bg-white/15">
            <Atras size={15} />
            Volver al resumen
          </button>
        </div>
      );
    }
    return (
      <Cierre
        segundos={duracion}
        temas={temas}
        slides={p.lienzo.orden.map((id) => p.lienzo.slides[id]).filter(Boolean)}
        paleta={p.paleta}
        reels={reels}
        subidas={subidas}
        cortandoUltimo={cortandoUltimo}
        cuenta={cuenta.estado}
        guardado={guardado}
        alNueva={nuevaCharla}
        alVerTablero={() => setVerTablero(true)}
      />
    );
  }

  // Antes de la primera slide, el carril rápido es la escena. Cuando el motor ya dibujó, se
  // apaga a la vista (sigue montado para medir «palabra → dibujo»): la proyección es una sola
  // slide encuadrada, sin piezas sueltas alrededor.
  const escena = p.slides === 0 && !p.foto?.plano;
  return (
    <>
      <div
        className={`pointer-events-none absolute z-[15] overflow-hidden transition-[top,left,width,height,opacity] duration-500 ease-salida ${
          escena ? "" : "opacity-0"
        }`}
        style={escena ? { left: 0, right: 0, ...zonaEscenario(compacto) } : { left: 20, width: 294, top: 74, height: 72 }}
      >
        {escena && <OndaVoz leer={leerOnda} final={charla} parcial={parcial} compacto={compacto} apagado={Boolean(focoRapido)} />}
        <CarrilRapido final={charla} parcial={parcial} marca={marca} insignia={false} rotulos={false} alMedir={setRapidoMs} alFoco={setFocoRapido} />
      </div>
      <Escenario
        video={adjuntar}
        compacto={compacto}
        espejo={espejo}
        retrato={cuadroRetrato || compacto}
        alGirar={movil ? () => void girar() : undefined}
        girando={girando}
        voz={voz}
        errorMotor={p.errorMotor}
        segundos={segundos}
        parcial={parcial}
        ultimaFrase={ultimaFrase}
        slides={p.slides}
        hablando={Boolean(charla || parcial)}
        carrilRapido={rapidoMs != null ? `${Math.round(rapidoMs)} ms` : "—"}
        carrilRico={carril.texto}
        ricoActivo={carril.activo}
        reels={reels.length}
        aviso={aviso}
        alVerAviso={() => {
          setAviso(null);
          setBandeja(true);
        }}
        codigo={codigo}
        conexion={conexion}
        publicoActivo={publicoDisponible}
        bandejaAbierta={bandeja}
        alPublico={() => setVerPublico(true)}
        alReels={() => setBandeja((v) => !v)}
        alHerramientas={p.alHerramientas}
        alTerminar={terminar}
        presentacion={p.presentacion}
        celular={botonCelular}
      />
      {bandeja && (
        <BandejaReels
          reels={reels}
          subidas={subidas}
          publicoActivo={publicoDisponible}
          codigo={codigo}
          compacto={compacto}
          alCortar={() => grab.current?.cortar("Corte manual", 2000)}
          alCerrar={() => setBandeja(false)}
        />
      )}
      {qr}
      {camaraCelular}
    </>
  );
}


const estadoEntero = <T,>(e: T) => e;

/** Estado del carril rico: la slide actual (o la última) con versión interactiva en juego. */
function carrilRico(l: EstadoLienzo, inicios: Map<string, number>, t: number) {
  // Anota cuándo empezó cada generación para contar sus segundos.
  for (const id of l.orden) {
    const r = l.slides[id]?.rica;
    if (r && (r.estado === "generando" || r.estado === "probando") && !inicios.has(`${id}:${r.version}`)) inicios.set(`${id}:${r.version}`, t);
  }
  const candidatas = [l.actual, ...[...l.orden].reverse()].filter(Boolean) as string[];
  const id = candidatas.find((i) => l.slides[i] && l.slides[i].rica.estado !== "no");
  if (!id) return { texto: "En espera", activo: false };
  const r = l.slides[id].rica;
  if (r.estado === "generando" || r.estado === "probando") {
    const desde = inicios.get(`${id}:${r.version}`) ?? t;
    return { texto: `Generando ${Math.max(0, Math.round((t - desde) / 1000))} s`, activo: true };
  }
  if (r.estado === "lista") return { texto: r.ms ? `Lista ${seg(r.ms)}` : "Lista", activo: false };
  return { texto: "Queda la base", activo: false };
}

/** Nombre de dónde se presenta, para mostrarlo; null si no se presenta. */
function nombreDestino(p: Presentacion): string | null {
  if (!p.destino) return null;
  return p.destino.tipo === "aqui" ? "esta pantalla" : p.destino.nombre;
}
