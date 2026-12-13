"use client";

import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { Microfono } from "@/design/icons";
import { QrCharla } from "../qr/QrCharla";
import { Atras, Isotipo, PuntoConexion, Tecla, type Conexion } from "./comun";

export type Permiso = "pendiente" | "pidiendo" | "concedido" | "denegado" | "sin-dispositivo" | "error";
type Dispositivo = { id: string; nombre: string };

type Props = {
  video: Ref<HTMLVideoElement>;
  permiso: Permiso;
  errorPermiso: string;
  alPermitir: () => void;
  camaras: Dispositivo[];
  mics: Dispositivo[];
  camara: string;
  mic: string;
  alCambiarCamara: (id: string) => void;
  alCambiarMic: (id: string) => void;
  nivel: number;
  /** El micrófono ya captó voz alguna vez (el check no parpadea entre palabras). */
  oido: boolean;
  sinVoz: boolean;
  modo: "gpt" | "claude" | "simulado";
  publicoActivo: boolean;
  codigo: string | null;
  conexion: Conexion;
  alProyectar: () => void;
  contexto: string;
  alCambiarContexto: (t: string) => void;
  alIniciar: () => void;
  alMesa: () => void;
};

type Estado = "ok" | "espera" | "falla";

/**
 * Antes de salir: lo que el speaker necesita confirmar (verse, oírse, que el motor
 * entienda y que el público pueda entrar) y una sola acción, «Salir en vivo».
 */
export function Preparacion({ video, ...p }: Props) {
  const conCamara = p.permiso === "concedido";
  const oye = conCamara && p.nivel > 0.06;
  const puede = conCamara && !p.sinVoz;

  const estadoCamara: Estado = conCamara ? "ok" : p.permiso === "pendiente" || p.permiso === "pidiendo" ? "espera" : "falla";
  const estadoPublico: Estado = !p.publicoActivo ? "falla" : p.conexion === "conectado" ? "ok" : p.conexion === "error" ? "falla" : "espera";

  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <header className="flex h-16 shrink-0 items-center gap-5 px-6 lg:px-10">
        <Link href="/" className="flex items-center gap-2.5 text-tinta-2 transition-colors hover:text-tinta">
          <Atras />
          <span className="text-[14px]">Volver</span>
        </Link>
        <span className="h-5 w-px bg-linea" />
        <span className="flex items-center gap-2.5">
          <Isotipo />
          <span className="text-[17px] font-medium tracking-[-0.02em]">liveguide</span>
          <span className="dato ml-1 text-tinta-3">Estudio</span>
        </span>
        <button type="button" onClick={p.alMesa} className="ml-auto flex items-center gap-2 text-[13px] text-tinta-3 transition-colors hover:text-tinta-2">
          Mesa de pruebas del motor <Tecla>H</Tecla>
        </button>
      </header>

      <main className="mx-auto grid w-full max-w-[1320px] flex-1 items-center gap-10 px-6 pb-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(380px,1fr)] lg:gap-12 lg:px-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(400px,1fr)_232px]">
        {/* Cómo te ve el público */}
        <section aria-label="Vista previa de cámara">
          <div className="relative aspect-video overflow-hidden rounded-[28px] border border-linea bg-noche-2">
            <video ref={video} autoPlay muted playsInline className={`h-full w-full -scale-x-100 object-cover ${conCamara ? "" : "opacity-0"}`} />
            {!conCamara && <AvisoPermiso permiso={p.permiso} error={p.errorPermiso} alPermitir={p.alPermitir} />}
            {conCamara && (
              <div className="glass-oscuro absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-full px-4 py-2.5">
                <Microfono size={18} className={oye ? "text-menta" : "text-tinta-2"} />
                <Nivel nivel={p.nivel} />
                <span className="dato w-[120px] text-right text-tinta-2">{oye ? "Te escucho" : "Decí algo"}</span>
              </div>
            )}
          </div>
          <p className="mt-4 text-[14px] text-tinta-3">
            En vivo tu cámara va chica, arriba a la derecha. El tablero ocupa la pantalla.
          </p>
        </section>

        {/* Lista de salida */}
        <section aria-label="Lista para salir en vivo" className="flex min-w-0 flex-col">
          <h1 className="text-[clamp(32px,3vw,44px)] leading-[0.98] xl:text-[34px] xl:whitespace-nowrap font-extralight tracking-[-0.04em]">Antes de salir en vivo</h1>
          <p className="mt-3 max-w-[44ch] text-[16px] leading-relaxed text-tinta-2">
            Hablá como siempre. El tablero se arma con tus ideas y cada idea que cerrás se corta como reel.
          </p>

          <ul className="mt-7 divide-y divide-linea border-y border-linea">
            <Fila estado={estadoCamara} titulo="Cámara">
              {conCamara ? (
                <Selector valor={p.camara} opciones={p.camaras} alCambiar={p.alCambiarCamara} etiqueta="Cámara" />
              ) : (
                <span className="text-tinta-3">{p.permiso === "denegado" ? "Bloqueada" : p.permiso === "sin-dispositivo" ? "No encontrada" : "Falta permiso"}</span>
              )}
            </Fila>
            <Fila estado={conCamara && p.oido ? "ok" : "espera"} titulo="Micrófono">
              {conCamara ? (
                <Selector valor={p.mic} opciones={p.mics} alCambiar={p.alCambiarMic} etiqueta="Micrófono" />
              ) : (
                <span className="text-tinta-3">Falta permiso</span>
              )}
            </Fila>
            <Fila estado={p.sinVoz ? "falla" : "ok"} titulo="Subtítulos y motor">
              {p.sinVoz ? (
                <span className="text-vivo">Este navegador no transcribe. Abrí en Chrome.</span>
              ) : (
                <span className="text-tinta-2">
                  Español · {p.modo !== "simulado" ? "motor con IA" : <span className="text-tinta">motor simulado (sin IA)</span>}
                </span>
              )}
            </Fila>
            <Fila estado={estadoPublico} titulo="Público">
              {p.publicoActivo ? (
                <button type="button" onClick={p.alProyectar} className="flex items-center gap-2.5 text-tinta-2 transition-colors hover:text-lima">
                  <PuntoConexion conexion={p.conexion} />
                  <span className="font-mono text-[13px] tracking-[0.08em] text-tinta">{p.codigo ?? "·····"}</span>
                  <span className="text-[14px] underline decoration-white/20 underline-offset-4">Mostrar QR aquí</span>
                  <Tecla>Q</Tecla>
                </button>
              ) : (
                <span className="text-tinta-3">Desactivado: la charla anda solo en esta pantalla</span>
              )}
            </Fila>
          </ul>

          <label className="mt-6 flex flex-col gap-2">
            <span className="flex items-baseline justify-between">
              <span className="text-[14px] text-tinta-2">¿De qué vas a hablar?</span>
              <span className="dato text-tinta-3">Opcional · orienta al motor</span>
            </span>
            <textarea
              value={p.contexto}
              onChange={(e) => p.alCambiarContexto(e.target.value)}
              rows={2}
              placeholder="Ej.: cómo funciona el corazón, para estudiantes de primer año"
              className="resize-none rounded-2xl border border-linea bg-white/[0.03] px-4 py-3 text-[15px] text-tinta outline-none placeholder:text-tinta-3 focus:border-lima/60"
            />
          </label>

          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <button
              type="button"
              disabled={!puede}
              onClick={p.alIniciar}
              className="flex h-14 items-center gap-3 rounded-full bg-lima pr-7 pl-6 text-[17px] font-medium text-noche transition-[background-color,color,filter] hover:brightness-105 disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-tinta-3 disabled:hover:brightness-100"
            >
              <span className="size-2.5 rounded-full bg-vivo" />
              Salir en vivo
            </button>
            <p className="text-[13px] leading-snug text-tinta-3">
              {!conCamara
                ? "Primero permití cámara y micrófono."
                : p.sinVoz
                  ? "Safari y Firefox no tienen reconocimiento de voz en vivo."
                  : "En vivo: Q muestra el QR · R abre los reels."}
            </p>
          </div>
        </section>

        {/* El público puede entrar antes de que empieces: el código existe desde ahora. */}
        <aside aria-label="QR para el público" className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          <p className="dato text-tinta-3">Que entren antes de empezar</p>
          {p.publicoActivo && p.codigo ? (
            <QrCharla codigo={p.codigo} />
          ) : (
            <p className="text-[14px] leading-relaxed text-tinta-3">Público desactivado: sin claves de Supabase no hay QR.</p>
          )}
        </aside>
      </main>
    </div>
  );
}

function Fila({ estado, titulo, children }: { estado: Estado; titulo: string; children: ReactNode }) {
  return (
    <li className="flex min-h-14 items-center gap-4 py-2.5">
      <Marca estado={estado} />
      <span className="w-[136px] shrink-0 text-[15px] text-tinta">{titulo}</span>
      <span className="flex min-w-0 flex-1 justify-end text-right text-[14px]">{children}</span>
    </li>
  );
}

function Marca({ estado }: { estado: Estado }) {
  if (estado === "ok")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-menta text-noche" aria-label="Listo">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  if (estado === "falla")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full border border-vivo text-vivo" aria-label="Revisar">
        <span className="h-2 w-0.5 rounded bg-current" />
      </span>
    );
  return <span className="size-5 shrink-0 rounded-full border border-white/25" aria-label="Pendiente" />;
}

function Selector({ valor, opciones, alCambiar, etiqueta }: { valor: string; opciones: { id: string; nombre: string }[]; alCambiar: (id: string) => void; etiqueta: string }) {
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      onChange={(e) => alCambiar(e.target.value)}
      className="max-w-full min-w-0 cursor-pointer truncate rounded-full border border-transparent bg-transparent py-1 pr-1 pl-3 text-right text-[14px] text-tinta-2 outline-none hover:border-linea focus:border-lima/60"
    >
      <option value="">Predeterminado del sistema</option>
      {opciones.map((d) => (
        <option key={d.id} value={d.id}>
          {d.nombre}
        </option>
      ))}
    </select>
  );
}

function Nivel({ nivel }: { nivel: number }) {
  // Barras discretas: se lee mejor que una barra continua a la distancia.
  const barras = 24;
  const encendidas = Math.round(Math.min(1, nivel * 1.4) * barras);
  return (
    <span className="flex h-3 flex-1 items-center gap-[3px]" aria-label="Nivel del micrófono" role="meter" aria-valuenow={Math.round(nivel * 100)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: barras }, (_, i) => (
        <span key={i} className={`h-full flex-1 rounded-full transition-colors duration-75 ${i < encendidas ? "bg-menta" : "bg-white/12"}`} />
      ))}
    </span>
  );
}

function AvisoPermiso({ permiso, error, alPermitir }: { permiso: Permiso; error: string; alPermitir: () => void }) {
  const textos: Record<Exclude<Permiso, "concedido">, { titulo: string; cuerpo: string; boton: string | null }> = {
    pendiente: {
      titulo: "Necesito verte y oírte",
      cuerpo: "La cámara alimenta los reels y el micrófono los subtítulos y el motor. Nada se graba hasta que salgas en vivo.",
      boton: "Permitir cámara y micrófono",
    },
    pidiendo: { titulo: "Aceptá el permiso del navegador", cuerpo: "Está arriba, junto a la barra de direcciones.", boton: null },
    denegado: {
      titulo: "La cámara está bloqueada",
      cuerpo: "Tocá el candado junto a la dirección, permití cámara y micrófono y reintentá.",
      boton: "Reintentar",
    },
    "sin-dispositivo": { titulo: "No encuentro cámara o micrófono", cuerpo: "Conectá uno y reintentá.", boton: "Reintentar" },
    error: { titulo: "No pude abrir la cámara", cuerpo: error || "Cerrá otras apps que la estén usando y reintentá.", boton: "Reintentar" },
  };
  const t = textos[permiso as Exclude<Permiso, "concedido">];
  return (
    <div className="absolute inset-0 grid place-items-center p-8 text-center">
      <div className="flex max-w-[420px] flex-col items-center gap-4">
        <p className="text-[26px] leading-tight font-extralight tracking-[-0.03em]">{t.titulo}</p>
        <p className="text-[15px] leading-relaxed text-tinta-2">{t.cuerpo}</p>
        {t.boton && (
          <button type="button" onClick={alPermitir} className="mt-2 h-12 rounded-full bg-lima px-6 font-medium text-noche hover:brightness-105">
            {t.boton}
          </button>
        )}
      </div>
    </div>
  );
}
