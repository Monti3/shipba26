"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Archivo, Cerrar, Chevron, Copiar, Descargar, Microfono, Pausa, Play, Reiniciar } from "@/design/icons";
import { EXTENSIONES_ACEPTADAS } from "@/lib/audio";
import { BRIEF_POR_DEFECTO, glosarioDesdeTexto, type Brief } from "@/lib/brief";
import type { MetricaLectura, Modo } from "@/lib/director";
import { CONFIANZA_MINIMA, VENTANAS_SEGUIDAS } from "@/lib/lienzo";
import type { FormatoReel } from "@/core/dominio/encuadre";
import type { Metricas } from "@/lib/metricas";
import { fijarFormatoReel, NOMBRE_FORMATO, useFormatoReel } from "@/lib/reel/formato";

/**
 * Mesa de pruebas del motor: cajón en PC, hoja en celular. Solo dibuja y avisa: el estado
 * y la lógica viven en `Prototipo`. Herramienta de desarrollador: densa, 13 px, datos en mono,
 * controles de 32 px en grupos segmentados. Una sola acción blanca a la vez (cargar la fuente
 * mientras no hay transcripción; después, reproducir).
 */

/** Archivos y frases: whisper-local, elevenlabs (Scribe v2), openai. Micrófono en vivo: elevenlabs-vivo. */
export type MotorVoz = "whisper-local" | "elevenlabs" | "openai" | "elevenlabs-vivo";
export type EstadoMicro = "inactivo" | "inicio" | "activo" | "fin";
export type LogMesa = { t: number; texto: string; tipo: "info" | "error" };
export type ProveedoresIA = Record<"gpt" | "claude", { disponible: boolean; director: string; artista?: string }> & {
  voz?: { servidor: boolean; elevenlabs?: boolean; openai?: boolean; tiempoReal?: boolean };
};

type Props = {
  abierta: boolean;
  alCerrar: () => void;

  /* Fuente */
  fuente: string;
  segmentos: number | null;
  duracionMs: number;
  audio: { nombre: string; mb: number } | null;
  motor: MotorVoz;
  alMotor: (m: MotorVoz) => void;
  transcribiendo: boolean;
  micro: EstadoMicro;
  /** ElevenLabs en vivo: «parcial 0,4 s · final 0,9 s». */
  latenciaVoz: string | null;
  alDemo: () => void;
  alAudio: (f: File | undefined) => void;
  alJson: (f: File | undefined) => void;
  alTranscribir: () => void;
  alMicro: () => void;
  alDescargar: () => void;

  /* Reproducción */
  tMs: number;
  reproduciendo: boolean;
  velocidad: number;
  alPlay: () => void;
  alReiniciar: () => void;
  alVelocidad: (v: number) => void;

  /* Motor */
  modo: Modo;
  alModo: (m: Modo) => void;
  proveedores: ProveedoresIA | null;
  seguir: boolean;
  alSeguir: () => void;
  alVerTodo: () => void;

  /* Brief */
  brief: Brief;
  alBrief: (b: Brief) => void;

  /* Solo el ensayo V2 (/vivo?motor=v2): fuente YouTube y micrófono del navegador. El estudio no los pasa. */
  ensayo?: {
    /** Formulario de YouTube (el iframe vive en el escenario: plegar la mesa no lo desmonta). */
    youtube: ReactNode;
    /** Hay una fuente en uso: las demás quedan deshabilitadas. */
    ocupada: boolean;
    /** El micrófono del ensayo usa el reconocimiento de Chrome, no Whisper. */
    microNavegador: boolean;
  };

  /* Métricas y registro */
  ultima: MetricaLectura | null;
  promedioMs: number;
  slides: number;
  racha: number | null;
  metricas: Metricas;
  logs: LogMesa[];
};

type Origen = "youtube" | "demo" | "audio" | "json" | "micro";

/* ---------------- formato ---------------- */

const coma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const seg = (ms: number | null | undefined) => (ms == null ? "—" : `${coma(ms / 1000)} s`);
const reloj = (ms: number, decimas = false) => {
  const s = ms / 1000;
  const resto = s % 60;
  const ss = decimas ? coma(resto).padStart(4, "0") : String(Math.floor(resto)).padStart(2, "0");
  return `${Math.floor(s / 60)}:${ss}`;
};
const hora = (t: number) => new Date(t).toLocaleTimeString("es-AR", { hour12: false });
const miles = (n: number) => (n >= 1000 ? `${coma(n / 1000)}k` : String(n));

/* ---------------- piezas compactas (locales a la mesa) ---------------- */

const ALTO = "h-8 max-md:h-9";
const BASE_BOTON = `inline-flex ${ALTO} shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors select-none [&>svg]:shrink-0 disabled:cursor-not-allowed disabled:opacity-35 aria-disabled:cursor-not-allowed aria-disabled:opacity-35`;
const TONOS = {
  primario: "bg-tinta text-noche hover:bg-white",
  secundario: "border border-linea bg-white/[0.04] text-tinta hover:border-linea-2 hover:bg-white/[0.08]",
  fantasma: "text-tinta-2 hover:bg-white/[0.06] hover:text-tinta",
} as const;
type Tono = keyof typeof TONOS;

/** `extra` con CUADRADO (solo ícono) o `px-2` reemplaza el relleno por defecto. */
const boton = (tono: Tono, extra = "") => `${BASE_BOTON} ${TONOS[tono]} ${/(^| )(px-\d|w-8)/.test(extra) ? "" : "px-3"} ${extra}`;
const CUADRADO = "w-8 max-md:w-9";
const CAMPO =
  "w-full rounded-lg border border-linea bg-white/[0.04] px-2.5 text-[13px] font-normal text-tinta outline-none transition-colors placeholder:text-tinta-3 hover:border-linea-2 focus:border-white/60";

/** Grupo segmentado: una opción activa (o ninguna). Sin píldoras: riel de 32 px con radio 8. */
function Segmentado<T extends string | number>({
  etiqueta,
  valor,
  opciones,
  alCambiar,
  deshabilitado = false,
  className = "",
}: {
  etiqueta: string;
  valor: T | null;
  opciones: { valor: T; texto: ReactNode; titulo?: string; apagada?: boolean }[];
  alCambiar: (v: T) => void;
  deshabilitado?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className={`flex ${ALTO} rounded-lg border border-linea bg-noche p-0.5 ${className}`}>
      {opciones.map((o) => {
        const activa = o.valor === valor;
        return (
          <button
            key={String(o.valor)}
            type="button"
            role="radio"
            aria-checked={activa}
            title={o.titulo}
            disabled={deshabilitado}
            onClick={() => alCambiar(o.valor)}
            className={`flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-[12px] whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              activa ? "bg-white/[0.14] font-medium text-tinta" : `font-normal hover:text-tinta ${o.apagada ? "text-tinta-3" : "text-tinta-2"}`
            }`}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

/** Sección plegable: encabezado de 36 px con el nombre en mono, un resumen a la derecha y acciones propias. */
function Seccion({
  titulo,
  resumen,
  acciones,
  abiertaAlInicio = true,
  crece = false,
  children,
}: {
  titulo: string;
  resumen?: ReactNode;
  acciones?: ReactNode;
  abiertaAlInicio?: boolean;
  crece?: boolean;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(abiertaAlInicio);
  const id = useId();
  return (
    <section className={`border-b border-linea ${crece && abierta ? "flex min-h-[220px] flex-1 flex-col" : "shrink-0"}`}>
      <div className="flex h-9 shrink-0 items-center pr-2 max-md:h-10">
        <button
          type="button"
          aria-expanded={abierta}
          aria-controls={id}
          onClick={() => setAbierta((v) => !v)}
          className="group flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 pr-2 pl-3 text-left"
        >
          <Chevron size={14} className={`shrink-0 text-tinta-3 transition-transform duration-150 group-hover:text-tinta ${abierta ? "rotate-90" : ""}`} />
          <h3 className="dato shrink-0 text-tinta-2 group-hover:text-tinta">{titulo}</h3>
          {resumen != null && <span className="ml-auto flex min-w-0 items-center gap-2 truncate font-mono text-[11px] text-tinta-3">{resumen}</span>}
        </button>
        {acciones}
      </div>
      {abierta && (
        <div id={id} className={`px-4 pt-1 pb-4 ${crece ? "flex min-h-0 flex-1 flex-col" : ""}`}>
          {children}
        </div>
      )}
    </section>
  );
}

/** Fila «etiqueta → control» del inspector. */
function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[68px] shrink-0 text-[12px] font-normal text-tinta-2">{etiqueta}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Ayuda({ children }: { children: ReactNode }) {
  return <p className="text-[12px] leading-snug font-normal text-tinta-3">{children}</p>;
}

/** Botón que abre el selector de archivos (el input queda oculto; se limpia para poder repetir el mismo archivo). */
function ElegirArchivo({ tono, acepta, alElegir, deshabilitado, children }: { tono: Tono; acepta: string; alElegir: (f: File | undefined) => void; deshabilitado?: boolean; children: ReactNode }) {
  return (
    <label className={`${boton(tono)} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white`} aria-disabled={deshabilitado || undefined}>
      {children}
      <input
        type="file"
        accept={acepta}
        disabled={deshabilitado}
        className="sr-only"
        onChange={(e) => {
          alElegir(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );
}

const MOTORES: { valor: MotorVoz; texto: string; titulo: string }[] = [
  { valor: "whisper-local", texto: "Whisper local", titulo: "Corre en esta compu (solo en local). Sin límite de tamaño." },
  { valor: "openai", texto: "Whisper API", titulo: "API de OpenAI" },
  { valor: "elevenlabs", texto: "ElevenLabs", titulo: "ElevenLabs Scribe v2 (archivo)" },
];

/** Micrófono: ElevenLabs en vivo (WebSocket) o Whisper por frases. */
const MOTORES_MICRO: { valor: MotorVoz; texto: string; titulo: string }[] = [
  { valor: "elevenlabs-vivo", texto: "ElevenLabs en vivo", titulo: "Scribe v2 Realtime por WebSocket: parciales al instante" },
  ...MOTORES.filter((m) => m.valor !== "elevenlabs"),
];

/* ---------------- la mesa ---------------- */

export function MesaPruebas(p: Props) {
  const [origenElegido, setOrigen] = useState<Origen>(p.ensayo ? "youtube" : "demo");
  const enMicro = p.micro !== "inactivo";
  const origen: Origen = enMicro ? "micro" : origenElegido;
  const hay = p.segmentos != null;
  const formato = useFormatoReel();
  const ocupada = p.transcribiendo || enMicro || Boolean(p.ensayo?.ocupada);
  // Una sola acción blanca: cargar la fuente mientras no hay transcripción; después manda el play.
  const tonoFuente: Tono = hay ? "secundario" : "primario";

  const registro = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = registro.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [p.logs.length]);

  const proveedor = p.modo === "simulado" ? null : (p.proveedores?.[p.modo] ?? null);
  const tiempoReal = Boolean(p.proveedores?.voz?.tiempoReal);
  const sinClave = (m: "claude" | "gpt") => Boolean(p.proveedores && !p.proveedores[m].disponible);
  const s = p.metricas.slide;
  const cache = s?.cacheLeidos ?? p.metricas.director?.cacheLeidos ?? null;
  const progreso = p.duracionMs ? Math.min(1, p.tMs / p.duracionMs) : 0;

  return (
    <aside
      aria-label="Mesa de pruebas del motor"
      inert={!p.abierta}
      className={`z-[70] overflow-hidden bg-noche-2 ease-salida max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:h-[78dvh] max-md:rounded-t-[20px] max-md:border-t max-md:border-linea max-md:pb-[env(safe-area-inset-bottom,0px)] max-md:transition-transform max-md:duration-300 md:relative md:h-full md:shrink-0 md:transition-[width] md:duration-300 ${
        p.abierta ? "max-md:translate-y-0 md:w-[384px] md:border-l md:border-linea" : "max-md:translate-y-full md:w-0"
      }`}
    >
      <div className="flex h-full w-full flex-col text-[13px] font-normal md:w-[384px]">
        <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-white/20 md:hidden" />
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-linea pr-2 pl-4">
          <p className="truncate text-[13px] font-medium">Mesa de pruebas</p>
          <span className="dato truncate text-tinta-3">Motor de slides</span>
          <button type="button" onClick={p.alCerrar} aria-label="Cerrar la mesa de pruebas (H)" className={`${boton("fantasma", "ml-auto gap-2 px-2")}`}>
            <kbd className="grid h-[18px] min-w-[18px] place-items-center rounded border border-linea px-1 font-mono text-[10px] text-tinta-3 max-md:hidden">H</kbd>
            <Cerrar size={16} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {/* ---------- Fuente ---------- */}
          <Seccion titulo="Fuente" resumen={hay ? `${p.segmentos} seg · ${reloj(p.duracionMs)}` : "vacía"}>
            <Segmentado<Origen>
              etiqueta="De dónde sale la charla"
              valor={origen}
              deshabilitado={ocupada}
              alCambiar={setOrigen}
              opciones={[
                ...(p.ensayo ? [{ valor: "youtube" as const, texto: "YouTube" }] : []),
                { valor: "demo", texto: "Demo" },
                { valor: "audio", texto: "Audio" },
                { valor: "json", texto: "JSON" },
                { valor: "micro", texto: "Micrófono" },
              ]}
            />

            <div className="mt-3 space-y-2.5">
              {origen === "youtube" && p.ensayo?.youtube}

              {origen === "demo" && (
                <div className="flex items-center gap-3">
                  <Ayuda>Charla grabada con audio, transcripción y brief. No gasta transcripción.</Ayuda>
                  <button type="button" className={boton(tonoFuente, "ml-auto")} onClick={p.alDemo}>
                    Cargar demo
                  </button>
                </div>
              )}

              {origen === "audio" && (
                <>
                  <div className="flex items-center gap-2">
                    <Archivo size={16} className="shrink-0 text-tinta-3" />
                    {p.audio ? (
                      <p className="flex min-w-0 flex-1 items-baseline gap-2">
                        <span className="truncate text-tinta">{p.audio.nombre}</span>
                        <span className="shrink-0 font-mono text-[11px] text-tinta-3">{coma(p.audio.mb)} MB</span>
                      </p>
                    ) : (
                      <p className="min-w-0 flex-1 truncate text-tinta-3">Ningún archivo</p>
                    )}
                    <ElegirArchivo tono={p.audio ? "secundario" : tonoFuente} acepta={EXTENSIONES_ACEPTADAS} alElegir={p.alAudio} deshabilitado={ocupada}>
                      {p.audio ? "Cambiar" : "Elegir audio"}
                    </ElegirArchivo>
                  </div>
                  <Segmentado<MotorVoz>
                    etiqueta="Motor de transcripción"
                    valor={p.motor === "elevenlabs-vivo" ? null : p.motor}
                    opciones={MOTORES}
                    alCambiar={p.alMotor}
                    deshabilitado={ocupada}
                  />
                  <button
                    type="button"
                    className={boton(p.audio ? tonoFuente : "secundario", "w-full")}
                    disabled={!p.audio || ocupada || p.motor === "elevenlabs-vivo"}
                    onClick={p.alTranscribir}
                  >
                    {p.transcribiendo ? "Transcribiendo…" : "Transcribir"}
                  </button>
                </>
              )}

              {origen === "json" && (
                <div className="flex items-center gap-3">
                  <Ayuda>
                    Formato Whisper (<span className="font-mono text-[11px]">segments</span>) o resúmenes con{" "}
                    <span className="font-mono text-[11px]">start_seconds</span>.
                  </Ayuda>
                  <ElegirArchivo tono={tonoFuente} acepta="application/json,.json" alElegir={p.alJson}>
                    Elegir JSON
                  </ElegirArchivo>
                </div>
              )}

              {origen === "micro" && p.ensayo?.microNavegador && (
                <>
                  <button
                    type="button"
                    className={boton(enMicro ? "secundario" : tonoFuente, "w-full")}
                    disabled={(p.ensayo.ocupada && !enMicro) || p.micro === "fin"}
                    onClick={p.alMicro}
                  >
                    {p.micro === "activo" ? <span className="punto-vivo" data-late /> : <Microfono size={15} />}
                    {p.micro === "activo" ? "Detener micrófono" : p.micro === "fin" ? "Terminando…" : "Escuchar el micrófono"}
                  </button>
                  <Ayuda>Reconocimiento de Chrome. Se pide permiso recién al tocar. Nada se transmite.</Ayuda>
                </>
              )}

              {origen === "micro" && !p.ensayo?.microNavegador && (
                <>
                  <Segmentado<MotorVoz>
                    etiqueta="Motor de transcripción"
                    valor={p.motor === "elevenlabs" ? null : p.motor}
                    opciones={MOTORES_MICRO.map((m) => (m.valor === "elevenlabs-vivo" && !tiempoReal ? { ...m, apagada: true, titulo: "Falta ELEVENLABS_API_KEY en el servidor" } : m))}
                    alCambiar={p.alMotor}
                    deshabilitado={ocupada}
                  />
                  <button
                    type="button"
                    className={boton(enMicro ? "secundario" : tonoFuente, "w-full")}
                    disabled={p.motor === "elevenlabs" || (p.motor === "elevenlabs-vivo" && !tiempoReal) || p.transcribiendo || p.reproduciendo || p.micro === "fin"}
                    onClick={p.alMicro}
                  >
                    {p.micro === "activo" ? <span className="punto-vivo" data-late /> : <Microfono size={15} />}
                    {p.micro === "inicio" ? "Cancelar" : p.micro === "activo" ? "Detener micrófono" : p.micro === "fin" ? "Terminando…" : "Escuchar"}
                  </button>
                  <Ayuda>
                    {p.motor === "elevenlabs"
                      ? "Elegí ElevenLabs en vivo o un Whisper."
                      : p.motor === "elevenlabs-vivo"
                        ? tiempoReal
                          ? "Scribe v2 Realtime: parciales mientras hablás y frases con tiempos por palabra."
                          : "El servidor no tiene ELEVENLABS_API_KEY: elegí un Whisper."
                        : "Whisper por frases: los subtítulos llegan al cerrar cada una."}
                  </Ayuda>
                  {p.motor === "elevenlabs-vivo" && p.latenciaVoz && (
                    <p className="font-mono text-[11px] text-tinta-2" aria-label="Latencia de ElevenLabs en vivo">
                      Latencia · {p.latenciaVoz}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Lo que quedó cargado, sea cual sea el origen. */}
            {hay && (
              <div className="mt-3 flex items-center gap-2 border-t border-linea pt-2.5">
                <span className="hecho shrink-0 scale-75" data-ok />
                <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-tinta-2" title={p.fuente}>
                  {p.fuente || "transcripción"}
                </p>
                <button type="button" className={boton("fantasma", CUADRADO)} onClick={p.alDescargar} aria-label="Descargar la transcripción en JSON" title="Descargar JSON (para no volver a pagar la transcripción)">
                  <Descargar size={16} />
                </button>
              </div>
            )}
          </Seccion>

          {/* ---------- Reproducción ---------- */}
          <Seccion titulo="Reproducción" resumen={hay ? `${reloj(p.tMs)} / ${reloj(p.duracionMs)}` : undefined}>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={boton(hay ? "primario" : "secundario", CUADRADO)}
                disabled={!hay || enMicro}
                onClick={p.alPlay}
                aria-label={p.reproduciendo ? "Pausa" : "Reproducir"}
                title={p.reproduciendo ? "Pausa" : "Reproducir"}
              >
                {p.reproduciendo ? <Pausa size={16} strokeWidth={2} /> : <Play size={16} fill="currentColor" />}
              </button>
              <button type="button" className={boton("secundario", CUADRADO)} disabled={!hay} onClick={p.alReiniciar} aria-label="Reiniciar" title="Reiniciar: vuelve a cero y limpia el tablero">
                <Reiniciar size={16} />
              </button>
              <Segmentado<number>
                etiqueta="Velocidad"
                className="ml-auto w-[204px]"
                valor={p.velocidad}
                alCambiar={p.alVelocidad}
                deshabilitado={!hay}
                opciones={[1, 1.25, 1.5, 2].map((v) => ({ valor: v, texto: <span className="font-mono text-[11px]">{String(v).replace(".", ",")}×</span> }))}
              />
            </div>
            <div
              role="progressbar"
              aria-label="Avance de la reproducción"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progreso * 100)}
              className="mt-3 h-[3px] w-full overflow-hidden rounded-full bg-white/10"
            >
              <div className="h-full rounded-full bg-tinta" style={{ width: `${progreso * 100}%` }} />
            </div>
            {hay ? (
              <div className="mt-2 flex justify-between font-mono text-[11px] text-tinta-3">
                <span className="text-tinta">{reloj(p.tMs, true)}</span>
                <span>{reloj(p.duracionMs)}</span>
              </div>
            ) : (
              <div className="mt-2">
                <Ayuda>Sin transcripción: cargá una fuente para reproducir.</Ayuda>
              </div>
            )}
          </Seccion>

          {/* ---------- Motor ---------- */}
          <Seccion titulo="Motor" resumen={p.modo === "simulado" ? "sin IA" : proveedor ? (proveedor.disponible ? (proveedor.artista ?? proveedor.director) : "sin clave") : undefined}>
            <Segmentado<Modo>
              etiqueta="Qué IA arma las slides"
              valor={p.modo}
              alCambiar={p.alModo}
              opciones={[
                { valor: "claude", texto: "Claude", apagada: sinClave("claude"), titulo: sinClave("claude") ? "Sin clave en este deploy" : undefined },
                { valor: "gpt", texto: "GPT", apagada: sinClave("gpt"), titulo: sinClave("gpt") ? "Sin clave en este deploy" : undefined },
                { valor: "simulado", texto: "Simulado" },
              ]}
            />
            {/* Dos modelos por proveedor: uno rápido decide qué mostrar, el grande escribe la slide. */}
            {p.modo === "simulado" ? (
              <div className="mt-2.5">
                <Ayuda>Sin IA: lecturas y slides de ejemplo. No consume claves.</Ayuda>
              </div>
            ) : (
              <dl className="mt-2.5 grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-1 font-mono text-[11px]">
                <dt className="text-tinta-3">decide</dt>
                <dd className="truncate text-tinta">{proveedor?.director ?? "—"}</dd>
                <dd className="text-tinta-3">rápido, cada lectura</dd>
                <dt className="text-tinta-3">dibuja</dt>
                <dd className="truncate text-tinta">{proveedor?.artista ?? "—"}</dd>
                <dd className="text-tinta-3">escribe la slide</dd>
                {proveedor && !proveedor.disponible && <dd className="col-span-3 mt-1 text-vivo">(sin clave) falta la clave de {p.modo === "claude" ? "Anthropic" : "OpenAI"} en este deploy</dd>}
              </dl>
            )}
            <div className="mt-3 border-t border-linea pt-3">
              <Fila etiqueta="Tablero">
                <div role="group" aria-label="Vista del tablero" className={`flex ${ALTO} rounded-lg border border-linea bg-noche p-0.5`}>
                  <button
                    type="button"
                    aria-pressed={p.seguir}
                    onClick={p.alSeguir}
                    className={`flex flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-[12px] whitespace-nowrap transition-colors ${p.seguir ? "bg-white/[0.14] font-medium text-tinta" : "text-tinta-2 hover:text-tinta"}`}
                  >
                    Seguir al speaker
                  </button>
                  <button
                    type="button"
                    aria-pressed={!p.seguir}
                    onClick={p.alVerTodo}
                    className={`flex flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-[12px] whitespace-nowrap transition-colors ${!p.seguir ? "bg-white/[0.14] font-medium text-tinta" : "text-tinta-2 hover:text-tinta"}`}
                  >
                    Ver todo
                  </button>
                </div>
              </Fila>
            </div>
          </Seccion>

          {/* ---------- Brief del speaker (LG-41) ---------- */}
          <Seccion
            titulo="Brief"
            abiertaAlInicio={false}
            resumen={
              <>
                <span className="truncate">{p.brief.glosario.length ? `${p.brief.glosario.length} términos` : p.brief.contexto ? "con contexto" : "por defecto"}</span>
                <span className="flex shrink-0 overflow-hidden rounded-[4px] border border-linea" aria-hidden>
                  {PALETA.map(({ k }) => (
                    <span key={k} className="size-3" style={{ background: p.brief.paleta[k] }} />
                  ))}
                </span>
              </>
            }
          >
            <div className="space-y-3">
              <Ayuda>Se carga antes de la charla y orienta a la IA.</Ayuda>
              <label className="block space-y-1.5">
                <span className="block text-[12px] text-tinta-2">Contexto</span>
                <textarea
                  className={`${CAMPO} h-[76px] resize-none py-2 leading-snug`}
                  value={p.brief.contexto}
                  placeholder="De qué trata la charla y para quién es"
                  onChange={(e) => p.alBrief({ ...p.brief, contexto: e.target.value })}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="flex items-baseline justify-between text-[12px] text-tinta-2">
                  Glosario <span className="font-mono text-[11px] text-tinta-3">separado por comas</span>
                </span>
                <input
                  key={p.brief.glosario.join("|")}
                  className={`${CAMPO} ${ALTO}`}
                  defaultValue={p.brief.glosario.join(", ")}
                  placeholder="LiveGuide, Supabase, bypass coronario"
                  onBlur={(e) => p.alBrief({ ...p.brief, glosario: glosarioDesdeTexto(e.target.value) })}
                />
              </label>
              <div>
                <span className="mb-1.5 block text-[12px] text-tinta-2">Paleta de las slides</span>
                <div className="grid grid-cols-4 gap-2">
                  {PALETA.map(({ k, nombre }) => (
                    <label key={k} className="block cursor-pointer">
                      <span className="relative block h-8 overflow-hidden rounded-lg border border-linea transition-colors hover:border-linea-2" style={{ background: p.brief.paleta[k] }}>
                        <input
                          type="color"
                          aria-label={`Color de ${nombre}`}
                          className="absolute inset-0 size-full cursor-pointer opacity-0"
                          value={p.brief.paleta[k]}
                          onChange={(e) => p.alBrief({ ...p.brief, paleta: { ...p.brief.paleta, [k]: e.target.value } })}
                        />
                      </span>
                      <span className="mt-1.5 block truncate text-[12px] text-tinta-2">{nombre}</span>
                      <span className="block truncate font-mono text-[10px] text-tinta-3 uppercase">{p.brief.paleta[k]}</span>
                    </label>
                  ))}
                </div>
              </div>
              <button type="button" className={boton("secundario")} onClick={() => p.alBrief(BRIEF_POR_DEFECTO)}>
                <Reiniciar size={14} />
                Volver al brief de LiveGuide
              </button>
            </div>
          </Seccion>

          {/* ---------- Reels ---------- */}
          <Seccion titulo="Reels" resumen={NOMBRE_FORMATO[formato].toLowerCase()}>
            <Segmentado<FormatoReel>
              etiqueta="Formato de los reels"
              valor={formato}
              alCambiar={fijarFormatoReel}
              opciones={[
                { valor: "educativo", texto: "Educativo", titulo: "Arriba el speaker, abajo la slide de la idea" },
                { valor: "camara", texto: "Cámara", titulo: "El speaker a pantalla completa" },
              ]}
            />
            <div className="mt-2.5">
              <Ayuda>
                {formato === "educativo"
                  ? "9:16 partido en dos: arriba el speaker con subtítulos, abajo la slide de la idea. Vale desde el próximo reel."
                  : "9:16 con el speaker a pantalla completa y subtítulos. Vale desde el próximo reel."}
              </Ayuda>
            </div>
          </Seccion>

          {/* ---------- Métricas ---------- */}
          <Seccion titulo="Métricas" resumen={p.ultima ? `director ${seg(p.ultima.ms)}` : undefined}>
            <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-linea bg-linea">
              <Dato etiqueta="director" valor={seg(p.ultima?.ms)} />
              <Dato etiqueta="promedio" valor={p.promedioMs ? seg(p.promedioMs) : "—"} />
              <Dato etiqueta="slides" valor={String(p.slides)} />
              <Dato etiqueta="1.er token" valor={seg(s?.primerTokenMs)} />
              <Dato etiqueta="1.er dibujo" valor={seg(s?.primerDibujoMs)} />
              <Dato etiqueta="slide lista" valor={seg(s?.listaMs)} />
              <Dato etiqueta="idea → dibujo" valor={seg(s?.ideaADibujoMs)} />
              <Dato etiqueta="idea → lista" valor={seg(s?.ideaAListaMs)} />
              <Dato etiqueta="caché" valor={cache == null ? "—" : cache > 0 ? `${miles(cache)} tok` : "no"} />
            </dl>
            {(p.ultima || s?.modelo) && (
              <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[11px]">
                {p.ultima && (
                  <>
                    <dt className="text-tinta-3">lectura</dt>
                    <dd className="min-w-0 text-tinta-2">
                      <span className="text-tinta">{p.ultima.lectura.accion}</span> · {p.ultima.lectura.tipo} · conf. {coma(p.ultima.lectura.confianza, 2)}
                      {p.racha != null && (
                        <>
                          {" "}· racha {p.racha}/{VENTANAS_SEGUIDAS}
                          {p.ultima.lectura.visual_rico && p.ultima.lectura.confianza < CONFIANZA_MINIMA && " (confianza baja)"}
                        </>
                      )}
                    </dd>
                  </>
                )}
                {s?.modelo && (
                  <>
                    <dt className="text-tinta-3">artista</dt>
                    <dd className="min-w-0 truncate text-tinta-2">
                      {s.modelo}
                      {s.rapido ? " · modo rápido" : ""}
                    </dd>
                  </>
                )}
              </dl>
            )}
          </Seccion>

          {/* ---------- Registro ---------- */}
          <Seccion
            titulo="Registro"
            crece
            resumen={p.logs.length ? String(p.logs.length) : undefined}
            acciones={
              <button
                type="button"
                className={boton("fantasma", CUADRADO)}
                disabled={!p.logs.length}
                aria-label="Copiar el registro"
                title="Copiar el registro"
                onClick={() => void navigator.clipboard?.writeText(p.logs.map((l) => `${hora(l.t)} ${l.tipo === "error" ? "ERROR " : ""}${l.texto}`).join("\n"))}
              >
                <Copiar size={15} />
              </button>
            }
          >
            <div ref={registro} className="min-h-0 flex-1 overflow-y-auto font-mono text-[11px] leading-[1.55]">
              {p.logs.length === 0 && <p className="text-tinta-3">Vacío. Cargá una fuente y reproducila: acá aparece cada lectura del director.</p>}
              {p.logs.slice(-40).map((l, i) => (
                <div key={`${l.t}-${i}`} className="flex gap-2.5">
                  <time className="shrink-0 text-tinta-3 tabular-nums">{hora(l.t)}</time>
                  <span className={`min-w-0 break-words ${l.tipo === "error" ? "text-vivo" : "text-tinta-2"}`}>{l.texto}</span>
                </div>
              ))}
            </div>
          </Seccion>
        </div>
      </div>
    </aside>
  );
}

const PALETA = [
  { k: "fondo", nombre: "Fondo" },
  { k: "texto", nombre: "Texto" },
  { k: "acento", nombre: "Acento" },
  { k: "acento2", nombre: "Acento 2" },
] as const;

/** Celda de la grilla de métricas: separadas por líneas de 1 px, no son tarjetas. */
function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex flex-col-reverse gap-px bg-noche-2 px-2.5 py-1.5">
      <dt className="truncate text-[11px] font-normal text-tinta-3">{etiqueta}</dt>
      <dd className={`font-mono text-[13px] tabular-nums ${valor === "—" ? "text-tinta-3" : "text-tinta"}`}>{valor}</dd>
    </div>
  );
}
