"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import type { MotorVoz, VistaEscucha } from "@/core/dominio/escucha";
import { Presentar, Reel } from "@/design/icons";
import type { ReelVivo } from "@/lib/vivo";
import { CamaraFlotante } from "./CamaraFlotante";
import { Ajustes, CRISTAL, Isotipo, PRINCIPAL, PuntoConexion, Qr, reloj, Tecla, type BotonCelular, type Conexion } from "./comun";
import { ALTO_FRANJA, FIN_ESCENARIO_COMPACTO, zonaEscenario } from "./pantalla";
import { useQR } from "./useQR";
import type { Presentacion } from "../presentacion/usePresentacion";

export { ALTO_FILA, ALTO_FRANJA } from "./pantalla";

type Props = {
  video: Ref<HTMLVideoElement>;
  compacto: boolean;
  espejo: boolean;
  retrato: boolean;
  alGirar?: () => void;
  girando: boolean;
  segundos: number;
  parcial: string;
  ultimaFrase: string;
  slides: number;
  /** Ya hay voz: el carril rápido empieza a dibujar y la invitación sobra. */
  hablando: boolean;
  /** Si la voz del speaker está llegando y por dónde se transcribe. */
  voz: VistaEscucha | null;
  /** El motor de slides no responde (sesión, llave, límite, red): se dice, no se esconde. */
  errorMotor: string | null;
  carrilRapido: string;
  carrilRico: string;
  ricoActivo: boolean;
  reels: number;
  aviso: ReelVivo | null;
  alVerAviso: () => void;
  codigo: string | null;
  conexion: Conexion;
  publicoActivo: boolean;
  bandejaAbierta: boolean;
  alPublico: () => void;
  alReels: () => void;
  alHerramientas: () => void;
  alTerminar: () => void;
  presentacion: Presentacion;
  /** Usar el teléfono como cámara (QR privado del speaker). Solo escritorio. */
  celular?: BotonCelular;
};

/**
 * En vivo: la slide es la pantalla. Fijo queda la marca con el reloj, la cámara flotante,
 * los subtítulos y el estado honesto de voz y motor.
 * - Escritorio («Tablero total»): los controles aparecen al mover el mouse y se van solos.
 * - Celular: slide arriba, subtítulos al medio y la barra de acciones al alcance del pulgar.
 */
export function Escenario({ video, ...p }: Props) {
  const [visibles, setVisibles] = useState(true);
  const [confirmar, setConfirmar] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const encima = useRef(false);
  const { qr } = useQR(p.compacto && p.publicoActivo ? p.codigo : null, 320);

  useEffect(() => {
    const mostrar = () => {
      setVisibles(true);
      if (espera.current) clearTimeout(espera.current);
      espera.current = setTimeout(() => !encima.current && setVisibles(false), 2800);
    };
    mostrar();
    window.addEventListener("pointermove", mostrar);
    window.addEventListener("keydown", mostrar);
    return () => {
      window.removeEventListener("pointermove", mostrar);
      window.removeEventListener("keydown", mostrar);
      if (espera.current) clearTimeout(espera.current);
    };
  }, []);

  useEffect(() => {
    if (!confirmar) return;
    const t = setTimeout(() => setConfirmar(false), 3500);
    return () => clearTimeout(t);
  }, [confirmar]);

  const tramo = p.parcial === "…" ? "" : p.parcial;
  const transcribiendo = p.parcial === "…";
  const palabrasParcial = tramo.split(/\s+/).filter(Boolean).slice(-10);
  const colaFinal = p.ultimaFrase
    .split(/\s+/)
    .filter(Boolean)
    .slice(-Math.max(4, (p.compacto ? 22 : 16) - palabrasParcial.length))
    .join(" ");
  const sinTexto = !colaFinal && palabrasParcial.length === 0;

  const vozAviso = p.voz?.tono === "aviso" ? p.voz : null;
  const tituloVoz = p.voz?.titulo ?? "Escuchando";
  const marca = (
    <>
      <Isotipo size={p.compacto ? 20 : 22} />
      <span className="text-[16px] font-medium tracking-[-0.02em]">liveguide</span>
      <span className="h-4 w-px bg-white/15" />
      <span className="dato flex items-center gap-2 text-tinta">
        <span className="relative grid size-2 place-items-center">
          <span className="absolute size-2 animate-ping rounded-full bg-vivo/60" />
          <span className="size-2 rounded-full bg-vivo" />
        </span>
        En vivo · {reloj(p.segundos)}
      </span>
    </>
  );
  // La apertura (onda de voz + texto que se ordena) la dibuja <OndaVoz> en la zona del escenario.
  const invitacion = false;
  const terminar = () => (confirmar ? p.alTerminar() : setConfirmar(true));

  /* ---------------- celular ---------------- */
  if (p.compacto) {
    return (
      <>
        <div className="plano absolute left-3 z-30 flex h-12 items-center gap-2.5 rounded-full pr-4 pl-3" style={{ top: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
          {marca}
        </div>
        <button
          type="button"
          onClick={p.alHerramientas}
          aria-label="Herramientas: mesa de pruebas del motor"
          className={`${CRISTAL} absolute right-3 z-30 size-12 p-0`}
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 10px)" }}
        >
          <Ajustes />
        </button>

        {invitacion && (
          <div className="pointer-events-none absolute inset-x-0 z-10 grid place-items-center px-6 text-center" style={zonaEscenario(true)}>
            <div>
              <p className="text-[30px] leading-tight font-extralight tracking-[-0.035em]">Empezá a hablar.</p>
              <p className="mt-2 text-[14px] leading-snug text-tinta">La primera slide aparece acá en unos segundos.</p>
            </div>
          </div>
        )}

        {/* Debajo de la slide: estado honesto, subtítulos y, abajo, lo que se toca. */}
        <div
          className="absolute inset-x-0 bottom-0 z-20 flex flex-col px-4"
          style={{ top: FIN_ESCENARIO_COMPACTO, paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)" }}
        >
          <div className="plano mt-1 flex min-h-12 items-center gap-3 rounded-[20px] px-3.5 py-2" role="status">
            <PuntoVoz voz={p.voz} />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] leading-tight font-medium">{p.errorMotor ? "El motor no responde" : tituloVoz}</span>
              {(p.errorMotor || p.voz?.detalle) && <span className="mt-0.5 block text-[12px] leading-snug text-tinta-2">{p.errorMotor ?? p.voz?.detalle}</span>}
            </span>
            <span className="dato shrink-0 text-right text-tinta-2">
              {p.slides === 0 ? "Sin slides" : `${p.slides} ${p.slides === 1 ? "slide" : "slides"}`}
              <span className={`block ${p.ricoActivo ? "text-tinta" : ""}`}>{p.carrilRico}</span>
            </span>
          </div>

          <p className="mt-4 min-h-0 flex-1 overflow-hidden px-1 text-[21px] leading-[1.32] font-light" aria-live="off">
            {sinTexto ? (
              <span className="text-tinta-2">{transcribiendo ? "Transcribiendo…" : vozAviso ? "" : "Tus palabras aparecen acá."}</span>
            ) : (
              <>
                <span className="text-tinta-2">{colaFinal} </span>
                <span className="font-medium text-tinta underline decoration-white/70 decoration-2 underline-offset-[6px]">{palabrasParcial.join(" ")}</span>
                {transcribiendo && <span className="text-tinta-2"> …</span>}
              </>
            )}
          </p>

          {/* QR siempre a mano: el que está al lado escanea la pantalla del speaker. */}
          {p.publicoActivo && p.codigo && (
            <button
              type="button"
              onClick={p.alPublico}
              aria-label={`Mostrar el QR de la charla ${p.codigo} a pantalla completa`}
              className="plano mb-3 flex w-fit items-center gap-3 self-start rounded-[22px] p-2 pr-4 text-left [@media(max-height:719px)]:hidden"
            >
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="" className="size-[84px] rounded-[14px]" />
              ) : (
                <span className="size-[84px] rounded-[14px] bg-white/10" />
              )}
              <span>
                <span className="dato flex items-center gap-1.5 text-tinta-2">
                  <PuntoConexion conexion={p.conexion} />
                  Público
                </span>
                <span className="mt-1 block font-mono text-[19px] tracking-[0.1em]">{p.codigo}</span>
                <span className="mt-0.5 block text-[12px] text-tinta-2">Tocá para agrandar</span>
              </span>
            </button>
          )}

          <div className="plano flex h-16 items-center gap-1 rounded-full p-2">
            <BotonBarra alClic={p.alPublico} etiqueta="QR">
              <Qr size={20} />
            </BotonBarra>
            <BotonBarra alClic={p.alReels} etiqueta={p.reels ? `Reels · ${p.reels}` : "Reels"} activo={p.bandejaAbierta}>
              <Reel size={20} />
            </BotonBarra>
            <button
              type="button"
              onClick={terminar}
              className={`ml-auto h-12 rounded-full px-5 text-[15px] ${confirmar ? `${PRINCIPAL}` : "bg-white/10 text-tinta active:bg-white/20"}`}
            >
              {confirmar ? "¿Terminar? Sí" : "Terminar"}
            </button>
          </div>
        </div>

        <div
          aria-live="polite"
          className={`absolute inset-x-4 z-30 flex justify-center transition-[opacity,translate] duration-500 ease-salida ${
            p.aviso && !p.bandejaAbierta ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
          }`}
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 88px)" }}
        >
          {p.aviso && <AvisoReel reel={p.aviso} alVer={p.alVerAviso} />}
        </div>

        <CamaraFlotante
          video={video}
          espejo={p.espejo}
          retrato={p.retrato}
          esquina="bd"
          tamano="media"
          margen={{ arriba: 70, abajo: 88, lado: 14 }}
          alGirar={p.alGirar}
          girando={p.girando}
        />
      </>
    );
  }

  /* ---------------- escritorio ---------------- */
  const controles = visibles || confirmar || p.bandejaAbierta;
  const { destino, posicion } = p.presentacion;
  const enProyector = destino ? (destino.tipo === "aqui" ? "esta pantalla" : destino.nombre) : null;
  // Se está mostrando una slide anterior: el speaker lo ve siempre, y vuelve con un toque.
  const fuera = posicion && !posicion.enVivo ? posicion : null;
  const alerta = p.errorMotor ? { titulo: "El motor no responde", detalle: p.errorMotor } : vozAviso ? { titulo: vozAviso.titulo, detalle: vozAviso.detalle } : null;

  return (
    <>
      {/* Arriba a la izquierda: marca + en vivo; los controles se asoman al lado. */}
      <div className="absolute top-5 left-5 z-30 flex items-center gap-2">
        <div className="plano flex h-11 items-center gap-3 rounded-full pr-4 pl-3">{marca}</div>

        <div
          onPointerEnter={() => (encima.current = true)}
          onPointerLeave={() => (encima.current = false)}
          className={`flex items-center gap-2 transition-[opacity,translate] duration-300 ease-salida ${controles ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-2 opacity-0"}`}
        >
          <Control alClic={p.alPublico} tecla="Q" etiqueta="Mostrar QR para el público">
            {p.publicoActivo ? <PuntoConexion conexion={p.conexion} /> : null}
            <span className="@max-5xl:hidden">Público</span>
            {p.codigo && p.publicoActivo && <span className="font-mono text-[12px] tracking-[0.08em] text-tinta-2 @max-5xl:hidden">{p.codigo}</span>}
          </Control>
          <Control alClic={() => p.presentacion.elegir(true)} tecla="P" etiqueta="Presentar en otra pantalla" activo={Boolean(p.presentacion.destino)}>
            <Presentar size={16} />
            <span className="max-w-[180px] truncate @max-5xl:hidden">{enProyector ? `En «${enProyector}»` : "Presentar"}</span>
          </Control>
          <Control alClic={p.alReels} tecla="R" etiqueta="Abrir reels" activo={p.bandejaAbierta}>
            <Reel size={16} />
            <span className="@max-5xl:hidden">Reels</span>
            {p.reels > 0 && <span className="font-mono text-[12px] text-tinta">{p.reels}</span>}
          </Control>
          <Control alClic={p.alHerramientas} tecla="H" etiqueta="Mesa de pruebas">
            <Ajustes size={16} />
            <span className="@max-5xl:hidden">Herramientas</span>
          </Control>
          <button type="button" onClick={terminar} className={`h-11 px-4 text-[14px] ${confirmar ? PRINCIPAL : CRISTAL}`}>
            {confirmar ? "¿Terminar la charla? Sí" : "Terminar"}
          </button>
        </div>
      </div>

      <CamaraFlotante video={video} espejo={p.espejo} retrato={p.retrato} esquina="ad" margen={{ arriba: 20, abajo: ALTO_FRANJA + 16, lado: 20 }} alGirar={p.alGirar} girando={p.girando} celular={p.celular} />

      {/* Aviso discreto: se cortó un reel. Va en la fila de arriba, al centro: nunca pisa la slide. */}
      <div
        aria-live="polite"
        className={`absolute top-5 right-[266px] z-20 transition-[opacity,translate] duration-500 ease-salida ${
          p.aviso && !p.bandejaAbierta ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
        }`}
      >
        {p.aviso && <AvisoReel reel={p.aviso} alVer={p.alVerAviso} />}
      </div>

      {invitacion && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 grid place-items-center px-10 text-center" style={{ bottom: ALTO_FRANJA }}>
          <div>
            <p className="text-[clamp(32px,3.4vw,52px)] leading-tight font-extralight tracking-[-0.035em]">Empezá a hablar.</p>
            <p className="mt-3 text-[17px] text-tinta">La slide se arma con tus ideas. La primera tarda unos segundos.</p>
          </div>
        </div>
      )}

      {/* Algo anda mal con la voz o el motor: se dice arriba de los subtítulos, sin tapar la slide. */}
      {alerta && (
        <div role="status" className="glass-oscuro absolute left-1/2 z-30 flex max-w-[min(720px,80%)] -translate-x-1/2 items-center gap-3 rounded-full py-2.5 pr-5 pl-4" style={{ bottom: ALTO_FRANJA + 14 }}>
          <span className="size-2.5 shrink-0 rounded-full border border-tinta" />
          <span className="text-[14px] font-medium whitespace-nowrap">{alerta.titulo}</span>
          {alerta.detalle && <span className="truncate text-[13px] text-tinta-2">{alerta.detalle}</span>}
        </div>
      )}

      {fuera && (
        <div
          role="status"
          className="glass-oscuro absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4"
          style={{ bottom: ALTO_FRANJA + (alerta ? 70 : 14) }}
        >
          <span className="dato text-tinta">
            Slide {fuera.n} de {fuera.total}
          </span>
          <span className="text-[13px] text-tinta-2">fuera del vivo</span>
          <button type="button" onClick={() => p.presentacion.navegar("vivo")} className="flex h-8 items-center gap-2 rounded-full bg-white/12 pr-2 pl-3 text-[13px] text-tinta hover:bg-white/20">
            Volver al vivo
            <Tecla>Fin</Tecla>
          </button>
        </div>
      )}

      {/* Abajo: una línea de subtítulos y, a la derecha, el estado de voz y motor. */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-8 border-t border-linea bg-noche pr-6 pl-8" style={{ height: ALTO_FRANJA }}>
        <p className="flex min-w-0 flex-1 justify-end overflow-hidden text-[24px] leading-none font-light whitespace-nowrap" aria-live="off">
          {sinTexto ? (
            <span className="text-tinta-2">{transcribiendo ? "Transcribiendo…" : "Escuchando…"}</span>
          ) : (
            <>
              <span className="text-tinta-2">{colaFinal}&nbsp;</span>
              <span className="text-tinta underline decoration-white/70 decoration-2 underline-offset-[8px]">{palabrasParcial.join(" ")}</span>
              {transcribiendo && <span className="text-tinta-2">&nbsp;…</span>}
            </>
          )}
        </p>
        <div className="flex w-[268px] shrink-0 flex-col gap-1.5 border-l border-white/12 pl-5 font-mono text-[10px] tracking-[0.06em] uppercase">
          <span className="flex items-center justify-between gap-3 text-tinta-2" title={p.voz?.detalle ?? undefined}>
            <span className="shrink-0">Voz</span>
            {/* Bien: por dónde se transcribe y cuánto tarda la frase (el punto dice si te escucha). Mal: qué pasa. */}
            <span className="flex items-center gap-1.5 truncate text-tinta">
              <PuntoVoz voz={p.voz} chico />
              {p.voz?.tono === "ok" && p.voz.motor
                ? `${MOTOR_CORTO[p.voz.motor]}${p.voz.latencia?.finalMs != null ? ` · ${(p.voz.latencia.finalMs / 1000).toFixed(1).replace(".", ",")} s` : ""}`
                : tituloVoz}
            </span>
          </span>
          <span className="flex justify-between gap-3 text-tinta-2">
            <span>Carril rápido</span>
            <span className="text-tinta">{p.carrilRapido}</span>
          </span>
          <span className="flex justify-between gap-3 text-tinta-2">
            <span>Carril rico</span>
            <span className="text-tinta">{p.carrilRico}</span>
          </span>
        </div>
      </div>
    </>
  );
}

const MOTOR_CORTO: Record<MotorVoz, string> = { elevenlabs: "ElevenLabs", servidor: "Servidor", navegador: "Navegador" };

/** Punto de la voz: lleno y latiendo si te escucha, gris en pausa, anillo hueco si hay un problema. */
function PuntoVoz({ voz, chico = false }: { voz: VistaEscucha | null; chico?: boolean }) {
  const medida = chico ? "size-1.5" : "size-2.5";
  if (voz?.tono === "aviso") return <span className={`${medida} shrink-0 rounded-full border border-tinta`} />;
  if (voz?.salud === "te-escucho")
    return (
      <span className={`relative grid ${medida} shrink-0 place-items-center`}>
        <span className={`absolute ${medida} animate-ping rounded-full bg-tinta/50`} />
        <span className={`${medida} rounded-full bg-tinta`} />
      </span>
    );
  return <span className={`${medida} shrink-0 rounded-full bg-tinta-3`} />;
}

function AvisoReel({ reel, alVer }: { reel: ReelVivo; alVer: () => void }) {
  return (
    <button type="button" onClick={alVer} className="plano flex h-11 w-[230px] items-center gap-2.5 rounded-full pr-4 pl-2 text-left">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-tinta text-noche">
        <Reel size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-tight font-medium">Reel listo</span>
        <span className="block truncate text-[12px] leading-tight text-tinta-2">{reel.titulo}</span>
      </span>
      <span className="dato text-tinta">Ver</span>
    </button>
  );
}

function BotonBarra({ alClic, etiqueta, activo = false, children }: { alClic: () => void; etiqueta: string; activo?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={alClic}
      className={`flex h-12 items-center gap-2 rounded-full px-4 text-[14px] transition-colors active:bg-white/15 ${activo ? "bg-white/15 text-tinta" : "text-tinta"}`}
    >
      {children}
      {etiqueta}
    </button>
  );
}

function Control({
  alClic,
  tecla,
  etiqueta,
  activo = false,
  children,
}: {
  alClic: () => void;
  tecla: string;
  etiqueta: string;
  activo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={alClic}
      aria-label={etiqueta}
      title={`${etiqueta} (${tecla})`}
      className={`${CRISTAL} h-11 pr-2.5 pl-4 text-[14px] ${activo ? "bg-white/15" : ""}`}
    >
      {children}
      <Tecla>{tecla}</Tecla>
    </button>
  );
}
