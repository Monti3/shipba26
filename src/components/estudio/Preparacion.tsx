"use client";

import { modoMotorDesde, V2_VISIBLE } from "@/core/dominio/motor";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode, type Ref } from "react";
import type { MotorVoz } from "@/core/dominio/escucha";
import { Microfono, Presentar } from "@/design/icons";
import { QrCharla } from "../qr/QrCharla";
import { CamaraFlotante } from "./CamaraFlotante";
import { Ajustes, Atras, Celular, CRISTAL, Girar, Isotipo, PRINCIPAL, PuntoConexion, Qr, Tecla, type BotonCelular, type Conexion } from "./comun";

export type Permiso = "pendiente" | "pidiendo" | "concedido" | "denegado" | "sin-dispositivo" | "error";
type Dispositivo = { id: string; nombre: string };

const VIA: Record<MotorVoz, string> = {
  elevenlabs: "ElevenLabs en vivo",
  servidor: "por servidor",
  navegador: "en el navegador",
};

type Props = {
  video: Ref<HTMLVideoElement>;
  /** Celular en vertical: otra composición, con la cámara flotante y la acción abajo. */
  compacto: boolean;
  permiso: Permiso;
  errorPermiso: string;
  alPermitir: () => void;
  camaras: Dispositivo[];
  mics: Dispositivo[];
  camara: string;
  mic: string;
  alCambiarCamara: (id: string) => void;
  alCambiarMic: (id: string) => void;
  espejo: boolean;
  retrato: boolean;
  /** Cambiar entre cámara frontal y trasera (solo celulares). */
  alGirar?: () => void;
  girando: boolean;
  frente: "user" | "environment";
  nivel: number;
  /** El micrófono ya captó voz alguna vez (el check no parpadea entre palabras). */
  oido: boolean;
  /** Por dónde se va a transcribir, o null si no hay cómo. */
  transcripcion: MotorVoz | null;
  /** Qué falta para tener subtítulos (null si hay motor de voz). */
  faltaVoz: string | null;
  /** Con cámara y micrófono siempre se puede salir, haya o no motor de voz (ver vozEnPreparacion). */
  puedeSalir: boolean;
  modo: "gpt" | "claude" | "simulado";
  publicoActivo: boolean;
  codigo: string | null;
  conexion: Conexion;
  alProyectar: () => void;
  /** Modo presentación: dónde se proyectan las slides (null = todavía no) y cómo elegirlo. */
  presentando: string | null;
  alPresentar: () => void;
  contexto: string;
  alCambiarContexto: (t: string) => void;
  alIniciar: () => void;
  alMesa: () => void;
  /** Usar el teléfono como cámara (QR privado). Sin esto, no se ofrece. */
  celular?: BotonCelular;
};

type Estado = "ok" | "espera" | "falla";

const TEXTOS: Record<Exclude<Permiso, "concedido">, { titulo: string; cuerpo: string; boton: string | null }> = {
  pendiente: {
    titulo: "Necesito verte y oírte",
    cuerpo: "La cámara alimenta los reels; el micrófono, los subtítulos y el motor. Nada se graba hasta que salgas en vivo.",
    boton: "Permitir cámara y micrófono",
  },
  pidiendo: { titulo: "Aceptá el permiso del navegador", cuerpo: "Buscá el cartel del navegador y tocá «Permitir».", boton: null },
  denegado: {
    titulo: "La cámara está bloqueada",
    cuerpo: "Tocá el candado junto a la dirección, permití cámara y micrófono y reintentá.",
    boton: "Reintentar",
  },
  "sin-dispositivo": { titulo: "No encuentro cámara o micrófono", cuerpo: "Conectá uno y reintentá.", boton: "Reintentar" },
  error: { titulo: "No pude abrir la cámara", cuerpo: "Cerrá otras apps que la estén usando y reintentá.", boton: "Reintentar" },
};

/**
 * Antes de salir: lo que el speaker necesita confirmar (verse, oírse, que el motor
 * entienda y que el público pueda entrar) y una sola acción, que cambia con el momento:
 * primero «Permitir cámara y micrófono», después «Salir en vivo».
 */
export function Preparacion({ video, ...p }: Props) {
  const conCamara = p.permiso === "concedido";
  const oye = conCamara && p.nivel > 0.06;
  const puede = conCamara && p.puedeSalir;
  const aviso = conCamara ? null : { ...TEXTOS[p.permiso as Exclude<Permiso, "concedido">], cuerpo: (p.permiso === "error" && p.errorPermiso) || TEXTOS[p.permiso as Exclude<Permiso, "concedido">].cuerpo };

  const estadoCamara: Estado = conCamara ? "ok" : p.permiso === "pendiente" || p.permiso === "pidiendo" ? "espera" : "falla";
  const estadoPublico: Estado = !p.publicoActivo ? "falla" : p.conexion === "conectado" ? "ok" : p.conexion === "error" ? "falla" : "espera";

  const filaVoz = (
    <Fila estado={p.transcripcion ? "ok" : "falla"} titulo="Subtítulos y motor" compacto={p.compacto}>
      {p.transcripcion ? (
        <span className="text-tinta-2">
          Español · {VIA[p.transcripcion]} · {p.modo !== "simulado" ? "motor con IA" : "motor simulado"}
        </span>
      ) : (
        <span className="text-tinta" data-testid="falta-voz">{p.faltaVoz ?? "Sin subtítulos en este equipo."}</span>
      )}
    </Fila>
  );

  const filaPublico = (
    <Fila estado={estadoPublico} titulo="Público" compacto={p.compacto}>
      {p.publicoActivo ? (
        <button type="button" onClick={p.alProyectar} className="flex min-h-11 items-center gap-2.5 text-tinta-2 transition-colors hover:text-tinta">
          <PuntoConexion conexion={p.conexion} />
          <span data-testid="codigo-sala" className="font-mono text-[13px] tracking-[0.08em] text-tinta">{p.codigo ?? "·····"}</span>
          <span className="flex items-center gap-1.5 text-[14px] whitespace-nowrap underline decoration-white/25 underline-offset-4">
            <Qr size={16} />
            Mostrar QR
          </span>
          {!p.compacto && <Tecla>Q</Tecla>}
        </button>
      ) : (
        <span className="text-tinta-3">Desactivado: la charla anda solo en esta pantalla</span>
      )}
    </Fila>
  );

  // Proyector: se deja listo antes de salir. Mientras no hay slides, muestra el QR para entrar.
  const filaProyector = (
    <Fila estado={p.presentando ? "ok" : "espera"} titulo="Proyector">
      <button type="button" onClick={p.alPresentar} className="flex min-h-11 items-center gap-2.5 text-tinta-2 transition-colors hover:text-tinta">
        <span className="flex items-center gap-1.5 text-[14px] whitespace-nowrap text-tinta underline decoration-white/25 underline-offset-4">
          <Presentar size={16} />
          {p.presentando ? `En «${p.presentando}»` : "Presentar en otra pantalla"}
        </span>
        <Tecla>P</Tecla>
      </button>
    </Fila>
  );

  const contexto = (
    <label className="flex flex-col gap-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] text-tinta">¿De qué vas a hablar?</span>
        <span className="dato text-tinta-2">Opcional</span>
      </span>
      <textarea
        value={p.contexto}
        onChange={(e) => p.alCambiarContexto(e.target.value)}
        rows={2}
        placeholder="Ej.: cómo funciona el corazón, para estudiantes de primer año"
        className="resize-none rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[16px] text-tinta outline-none placeholder:text-tinta-3 focus:border-white/45 md:text-[15px]"
      />
    </label>
  );

  const botonPrincipal = (clase: string) =>
    conCamara ? (
      <button type="button" disabled={!puede} onClick={p.alIniciar} className={`${PRINCIPAL} ${clase}`}>
        <span className={`size-2.5 rounded-full ${puede ? "bg-vivo" : "bg-tinta-3"}`} />
        Salir en vivo
      </button>
    ) : aviso?.boton ? (
      <button type="button" onClick={p.alPermitir} className={`${PRINCIPAL} ${clase}`}>
        {aviso.boton}
      </button>
    ) : (
      <button type="button" disabled className={`${PRINCIPAL} ${clase}`}>
        Esperando el permiso…
      </button>
    );

  /* ---------------- celular ---------------- */
  if (p.compacto) {
    return (
      <div className="absolute inset-0 z-40 overflow-hidden bg-noche">
        <header
          className="plano absolute inset-x-3 z-20 flex h-12 items-center gap-2 rounded-full pr-1.5 pl-1.5"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 10px)" }}
        >
          <Link href="/" aria-label="Volver al inicio" className="grid size-9 place-items-center rounded-full text-tinta-2 active:bg-white/10">
            <Atras />
          </Link>
          <Isotipo size={20} />
          <span className="text-[16px] font-medium tracking-[-0.02em]">liveguide</span>
          <span className="dato text-tinta-2">Estudio</span>
          <button type="button" onClick={p.alMesa} aria-label="Herramientas: mesa de pruebas del motor" className="ml-auto grid size-9 place-items-center rounded-full text-tinta active:bg-white/10">
            <Ajustes />
          </button>
        </header>

        <main
          className="absolute inset-0 flex flex-col gap-4 overflow-y-auto px-4"
          style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 78px)", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 124px)" }}
        >
          {/* El título deja libre la esquina donde arranca la cámara. */}
          <div className={conCamara ? "min-h-[236px] pr-[142px]" : ""}>
            <h1 className="text-[34px] leading-[1.02] font-extralight tracking-[-0.04em] text-balance">{aviso ? aviso.titulo : "Antes de salir en vivo"}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">
              {aviso ? aviso.cuerpo : "Hablá como siempre. Las slides se arman con tus ideas y cada idea que cerrás se corta como reel."}
            </p>
          </div>

          <ul className="plano divide-y divide-white/10 rounded-[26px] px-4">
            <Fila estado={estadoCamara} titulo="Cámara" compacto>
              {conCamara ? (
                p.alGirar ? (
                  <button type="button" onClick={p.alGirar} disabled={p.girando} className="flex min-h-11 items-center gap-2 text-tinta-2 active:text-tinta">
                    {p.frente === "user" ? "Frontal" : "Trasera"}
                    <span className="grid size-8 place-items-center rounded-full bg-white/10 text-tinta">
                      <Girar size={16} />
                    </span>
                  </button>
                ) : (
                  <span className="text-tinta-2">Lista</span>
                )
              ) : (
                <span className="text-tinta-3">{p.permiso === "denegado" ? "Bloqueada" : p.permiso === "sin-dispositivo" ? "No encontrada" : "Falta permiso"}</span>
              )}
            </Fila>
            <Fila estado={conCamara && p.oido ? "ok" : "espera"} titulo="Micrófono" compacto>
              {conCamara ? (
                <span className="flex w-[176px] items-center gap-2.5">
                  <Nivel nivel={p.nivel} barras={12} />
                  <span className="dato w-[88px] shrink-0 text-right whitespace-nowrap text-tinta-2">{oye ? "Te escucho" : p.oido ? "Listo" : "Decí algo"}</span>
                </span>
              ) : (
                <span className="text-tinta-3">Falta permiso</span>
              )}
            </Fila>
            {filaVoz}
            {filaPublico}
            {V2_VISIBLE && (
              <Fila estado="ok" titulo="Motor" compacto>
                <SelectorMotor />
              </Fila>
            )}
          </ul>

          <div className="plano rounded-[26px] p-4">{contexto}</div>
        </main>

        {conCamara && (
          <CamaraFlotante
            video={video}
            espejo={p.espejo}
            retrato={p.retrato}
            esquina="ad"
            margen={{ arriba: 74, abajo: 116, lado: 14 }}
            alGirar={p.alGirar}
            girando={p.girando}
          />
        )}

        {/* La acción, al alcance del pulgar. */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-noche from-70% to-transparent px-4 pt-8"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)" }}
        >
          <div className="pointer-events-auto">{botonPrincipal("h-14 w-full text-[17px]")}</div>
          <p className="mt-2.5 text-center text-[12px] leading-snug text-tinta-2">
            {!conCamara ? "El navegador te va a pedir permiso una sola vez." : p.transcripcion ? "Podés mover la cámara, cambiarla o minimizarla." : "Salís sin subtítulos: la cámara, los reels y el público andan igual."}
          </p>
        </div>
      </div>
    );
  }

  /* ---------------- escritorio ---------------- */
  return (
    <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-noche">
      <header className="relative flex h-[76px] shrink-0 items-center px-6 lg:px-10">
        <div className="plano flex h-12 items-center gap-4 rounded-full pr-5 pl-2">
          <Link href="/" className="flex h-9 items-center gap-2 rounded-full pr-3 pl-2.5 text-tinta-2 transition-colors hover:bg-white/10 hover:text-tinta">
            <Atras />
            <span className="text-[14px]">Volver</span>
          </Link>
          <span className="h-5 w-px bg-white/15" />
          <span className="flex items-center gap-2.5">
            <Isotipo />
            <span className="text-[17px] font-medium tracking-[-0.02em]">liveguide</span>
            <span className="dato ml-1 text-tinta-2">Estudio</span>
          </span>
        </div>
        <button type="button" onClick={p.alMesa} className={`${CRISTAL} ml-auto h-12 gap-2.5 pr-3 pl-4 text-[13px] whitespace-nowrap`}>
          <Ajustes size={16} />
          Mesa de pruebas
          <Tecla>H</Tecla>
        </button>
      </header>

      <main className="relative mx-auto grid w-full max-w-[1320px] flex-1 items-center gap-8 px-6 pb-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(380px,1fr)] lg:gap-10 lg:px-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(400px,1fr)_232px]">
        {/* Cómo te ve el público */}
        <section aria-label="Vista previa de cámara">
          <div className="relative aspect-video overflow-hidden rounded-[28px] border border-white/12 bg-noche-2">
            <video ref={video} autoPlay muted playsInline className={`h-full w-full object-cover ${p.espejo ? "-scale-x-100" : ""} ${conCamara ? "" : "opacity-0"}`} />
            {aviso && (
              <div className="absolute inset-0 grid place-items-center p-8 text-center">
                <div className="flex max-w-[420px] flex-col items-center gap-4">
                  <p className="text-[26px] leading-tight font-extralight tracking-[-0.03em]">{aviso.titulo}</p>
                  <p className="text-[15px] leading-relaxed text-tinta-2">{aviso.cuerpo}</p>
                  {aviso.boton && (
                    <button type="button" onClick={p.alPermitir} className={`${PRINCIPAL} mt-2 h-12 px-6`}>
                      {aviso.boton}
                    </button>
                  )}
                </div>
              </div>
            )}
            {conCamara && (
              <div className="glass-oscuro absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-full px-4 py-2.5">
                <Microfono size={18} className={oye ? "text-tinta" : "text-tinta-3"} />
                <Nivel nivel={p.nivel} />
                <span className="dato w-[120px] text-right text-tinta-2">{oye ? "Te escucho" : "Decí algo"}</span>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="text-[14px] text-tinta-2">En vivo tu cámara va chica y la podés mover. La slide ocupa la pantalla.</p>
            {p.celular && conCamara && (
              <button type="button" onClick={p.celular.alAbrir} aria-pressed={p.celular.activa} className={`${CRISTAL} h-11 gap-2.5 pr-3 pl-4 text-[14px] whitespace-nowrap`}>
                <Celular size={17} />
                {p.celular.texto ?? "Usar la cámara del celular"}
                <Tecla>C</Tecla>
              </button>
            )}
          </div>
        </section>

        {/* Lista de salida */}
        <section aria-label="Lista para salir en vivo" className="plano flex min-w-0 flex-col rounded-[32px] p-7 lg:p-8">
          <h1 className="text-[clamp(30px,2.8vw,40px)] leading-[0.98] font-extralight tracking-[-0.04em] xl:text-[32px] xl:whitespace-nowrap">Antes de salir en vivo</h1>
          <p className="mt-3 max-w-[44ch] text-[15px] leading-relaxed text-tinta-2">
            Hablá como siempre. Las slides se arman con tus ideas y cada idea que cerrás se corta como reel.
          </p>

          <ul className="mt-6 divide-y divide-white/10 border-y border-white/10">
            <Fila estado={estadoCamara} titulo="Cámara">
              {conCamara ? (
                <Selector valor={p.camara} opciones={p.camaras} alCambiar={p.alCambiarCamara} etiqueta="Cámara" />
              ) : (
                <span className="text-tinta-3">{p.permiso === "denegado" ? "Bloqueada" : p.permiso === "sin-dispositivo" ? "No encontrada" : "Falta permiso"}</span>
              )}
            </Fila>
            <Fila estado={conCamara && p.oido ? "ok" : "espera"} titulo="Micrófono">
              {conCamara ? <Selector valor={p.mic} opciones={p.mics} alCambiar={p.alCambiarMic} etiqueta="Micrófono" /> : <span className="text-tinta-3">Falta permiso</span>}
            </Fila>
            {filaVoz}
            {filaPublico}
            {V2_VISIBLE && (
              <Fila estado="ok" titulo="Motor">
                <SelectorMotor />
              </Fila>
            )}
            {filaProyector}
          </ul>

          <div className="mt-6">{contexto}</div>

          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            {conCamara ? (
              botonPrincipal("h-14 pr-7 pl-6 text-[17px]")
            ) : (
              <button type="button" disabled className={`${PRINCIPAL} h-14 pr-7 pl-6 text-[17px]`}>
                <span className="size-2.5 rounded-full bg-tinta-3" />
                Salir en vivo
              </button>
            )}
            <p className="text-[13px] leading-snug text-tinta-2">
              {!conCamara ? "Primero permití cámara y micrófono." : !p.transcripcion ? "Salís sin subtítulos: la cámara, los reels y el público andan igual." : "En vivo: Q muestra el QR · R abre los reels · P presenta en otra pantalla."}
            </p>
          </div>
        </section>

        {/* El público puede entrar antes de que empieces: el código existe desde ahora. */}
        <aside aria-label="QR para el público" className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          <p className="dato text-tinta-2">Que entren antes de empezar</p>
          {p.publicoActivo && p.codigo ? (
            <QrCharla codigo={p.codigo} />
          ) : (
            <p className="text-[14px] leading-relaxed text-tinta-2">Público desactivado: sin claves de Supabase no hay QR.</p>
          )}
        </aside>
      </main>
    </div>
  );
}

/**
 * Motor de la charla en vivo: V1 (por defecto) o V2 (escena viva + transición editorial). Los dos
 * transmiten, graban reels y publican. Cambiar es NAVEGAR (carga completa): ElegirMotor decide el modo
 * una sola vez al montar y la cámara y la sala de este estudio se sueltan al salir. No se guarda nada
 * (ni lg-modo ni el brief). «Ensayar con YouTube» abre el laboratorio V2, que nunca transmite.
 */
function SelectorMotor() {
  // Se lee de la URL sin useSearchParams (sin otro límite de Suspense); en el servidor, V1.
  const modo = useSyncExternalStore(
    () => () => {},
    () => modoMotorDesde(window.location.search),
    () => "v1" as const,
  );
  const v2 = modo === "v2";
  const opcion = (activa: boolean) =>
    `grid h-full place-items-center rounded-full px-3.5 whitespace-nowrap transition-colors ${
      activa ? "bg-tinta font-medium text-noche" : "text-tinta-2 hover:text-tinta"
    }`;
  return (
    <span className="inline-flex items-center gap-3">
      <span role="group" aria-label="Motor de la charla" className="inline-flex h-9 items-center rounded-full border border-white/15 p-0.5 text-[13px]">
        <a href="/vivo" aria-current={!v2 ? "true" : undefined} className={opcion(!v2)} title="Motor V1: slides 2D/3D generadas por idea.">
          V1
        </a>
        <a href="/vivo?motor=v2" aria-current={v2 ? "true" : undefined} className={opcion(v2)} title="Motor V2: escena viva 3D/SVG que cambia con lo que explicás.">
          V2
        </a>
      </span>
      {v2 && (
        <a href="/vivo?motor=v2&ensayo=1" className="dato text-tinta-3 underline-offset-4 hover:text-tinta hover:underline">
          Ensayar con YouTube
        </a>
      )}
    </span>
  );
}

function Fila({ estado, titulo, compacto = false, children }: { estado: Estado; titulo: string; compacto?: boolean; children: ReactNode }) {
  return (
    <li className="flex min-h-14 items-center gap-3.5 py-2">
      <Marca estado={estado} />
      <span className={`shrink-0 text-[15px] text-tinta ${compacto ? "" : "w-[136px]"}`}>{titulo}</span>
      <span className="flex min-w-0 flex-1 justify-end text-right text-[14px] leading-snug">{children}</span>
    </li>
  );
}

/** Monocromo: listo = disco blanco con tilde noche; revisar = anillo blanco con barra; pendiente = anillo gris. */
function Marca({ estado }: { estado: Estado }) {
  if (estado === "ok")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-tinta text-noche" aria-label="Listo">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  if (estado === "falla")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full border border-tinta text-tinta" aria-label="Revisar">
        <span className="h-2 w-0.5 rounded bg-current" />
      </span>
    );
  return <span className="size-5 shrink-0 rounded-full border border-white/30" aria-label="Pendiente" />;
}

function Selector({ valor, opciones, alCambiar, etiqueta }: { valor: string; opciones: { id: string; nombre: string }[]; alCambiar: (id: string) => void; etiqueta: string }) {
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      onChange={(e) => alCambiar(e.target.value)}
      className="max-w-full min-w-0 cursor-pointer truncate rounded-full border border-transparent bg-transparent py-1 pr-1 pl-3 text-right text-[14px] text-tinta-2 outline-none hover:border-white/15 focus:border-white/45"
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

function Nivel({ nivel, barras = 24 }: { nivel: number; barras?: number }) {
  // Barras discretas: se lee mejor que una barra continua a la distancia.
  const encendidas = Math.round(Math.min(1, nivel * 1.4) * barras);
  return (
    <span className="flex h-3 flex-1 items-center gap-[3px]" aria-label="Nivel del micrófono" role="meter" aria-valuenow={Math.round(nivel * 100)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: barras }, (_, i) => (
        <span key={i} className={`h-full flex-1 rounded-full transition-colors duration-75 ${i < encendidas ? "bg-tinta" : "bg-white/15"}`} />
      ))}
    </span>
  );
}
