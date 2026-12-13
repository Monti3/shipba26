"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TEXTO_RECHAZO } from "@/core/dominio/camara";
import { Microfono } from "@/design/icons";
import { CelularCamara, type VistaCelular } from "@/lib/camara/celular";
import { Girar, Isotipo } from "../estudio/comun";

/**
 * /camara/<token> · el teléfono del speaker como cámara de la charla.
 * Pantalla negra, vista propia a todo el alto y pocos botones grandes: se usa con una mano,
 * apoyado en un trípode, en vertical u horizontal.
 */
export function VistaCamaraCelular() {
  const token = useParams<{ token: string }>()?.token ?? "";
  // Cada reintento es una sesión nueva: cámara, claves guardadas y conexión desde cero.
  const [intento, setIntento] = useState(0);
  return <Sesion key={intento} token={token} alReintentar={() => setIntento((n) => n + 1)} />;
}

function Sesion({ token, alReintentar }: { token: string; alReintentar: () => void }) {
  const [vista, setVista] = useState<VistaCelular | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const celular = useRef<CelularCamara | null>(null);

  useEffect(() => {
    const c = new CelularCamara({ token, al: { vista: setVista, stream: setStream } });
    celular.current = c;
    // El token se revisa en el navegador (reloj y almacenamiento del teléfono).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVista(c.vista());
    return () => {
      c.destruir();
      if (celular.current === c) celular.current = null;
    };
  }, [token]);

  if (!vista) return <main className="h-dvh bg-noche" />;

  if (vista.fase === "inicio" || vista.fase === "permiso" || vista.fase === "sin-camara") {
    const falla = vista.fase === "sin-camara";
    return (
      <Aviso
        titulo={falla ? vista.texto : "Este celular va a ser la cámara de tu charla"}
        cuerpo={falla ? (vista.detalle ?? "") : "La imagen va directo a tu PC, sin pasar por ningún servidor. Apoyalo o ponelo en un trípode: la pantalla queda encendida sola."}
      >
        <button type="button" disabled={vista.fase === "permiso"} onClick={() => void celular.current?.conectar()} className="boton-primario h-14 w-full text-[17px]">
          {vista.fase === "permiso" ? "Esperando el permiso…" : falla ? "Reintentar" : "Conectar cámara"}
        </button>
        <p className="mt-3 text-center text-[12px] leading-snug text-tinta-2">El navegador te va a pedir permiso para la cámara y el micrófono.</p>
      </Aviso>
    );
  }

  if (vista.fase === "rechazo" || vista.fase === "cerrada") {
    const t = vista.fase === "cerrada" ? { titulo: "Desconectado", cuerpo: "La PC volvió a su cámara. Ya podés cerrar esta pestaña." } : TEXTO_RECHAZO[vista.motivo ?? "formato"];
    return (
      <Aviso titulo={t.titulo} cuerpo={t.cuerpo}>
        {vista.motivo === "sin-estudio" && (
          <button type="button" onClick={alReintentar} className="boton-primario h-14 w-full text-[17px]">
            Reintentar
          </button>
        )}
      </Aviso>
    );
  }

  const activa = vista.fase === "activa";
  return (
    <main className="fixed inset-0 overflow-hidden bg-noche text-tinta select-none">
      <video
        ref={(el) => {
          if (el && el.srcObject !== stream) el.srcObject = stream;
        }}
        autoPlay
        muted
        playsInline
        aria-label="Lo que ve tu cámara"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${vista.frente === "user" ? "-scale-x-100" : ""} ${vista.girando ? "opacity-30" : ""}`}
      />

      {/* Estado, siempre arriba: es lo único que hay que leer de lejos. */}
      <div
        role="status"
        data-estado-camara={vista.fase}
        className="glass-oscuro absolute left-3 flex min-h-12 max-w-[calc(100%-24px)] items-center gap-2.5 rounded-full py-2 pr-5 pl-4"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)", marginLeft: "env(safe-area-inset-left, 0px)" }}
      >
        {activa ? (
          <span className="relative grid size-2.5 shrink-0 place-items-center">
            <span className="absolute size-2.5 animate-ping rounded-full bg-vivo/60" />
            <span className="size-2.5 rounded-full bg-vivo" />
          </span>
        ) : (
          <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-tinta-2" />
        )}
        <span className="text-[15px] leading-tight font-medium">{vista.texto}</span>
      </div>
      {vista.detalle && (
        <p className="glass-oscuro absolute inset-x-3 rounded-2xl px-4 py-3 text-[14px] leading-snug" style={{ top: "calc(env(safe-area-inset-top, 0px) + 72px)" }}>
          {vista.detalle}
        </p>
      )}

      {/* Controles al alcance del pulgar: abajo en vertical, al costado en horizontal. */}
      <div
        className="absolute inset-x-0 bottom-0 flex flex-col gap-3 px-4 pt-10 landscape:inset-x-auto landscape:inset-y-0 landscape:right-0 landscape:w-[232px] landscape:justify-center landscape:px-4 landscape:pt-0"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)", paddingRight: "calc(env(safe-area-inset-right, 0px) + 16px)" }}
      >
        <div className="flex items-start justify-center gap-3">
          <Redondo etiqueta={vista.frente === "user" ? "Frontal" : "Trasera"} titulo="Cambiar entre cámara frontal y trasera" alClic={() => void celular.current?.girar()} inactivo={vista.girando}>
            <Girar size={26} />
          </Redondo>
          {vista.linterna !== null && (
            <Redondo etiqueta="Linterna" titulo={vista.linterna ? "Apagar la linterna" : "Prender la linterna"} alClic={() => void celular.current?.alternarLinterna()} encendido={vista.linterna}>
              <Linterna />
            </Redondo>
          )}
          {vista.conMicrofono && (
            <Redondo
              etiqueta={!vista.pcUsaAudio ? "Audio: PC" : vista.silenciado ? "Silenciado" : "Micrófono"}
              titulo={!vista.pcUsaAudio ? "La PC está usando su propio micrófono" : vista.silenciado ? "Activar el micrófono" : "Silenciar el micrófono"}
              alClic={() => celular.current?.alternarSilencio()}
              inactivo={!vista.pcUsaAudio}
              encendido={vista.pcUsaAudio && !vista.silenciado}
              tachado={vista.pcUsaAudio && vista.silenciado}
            >
              <Microfono size={26} />
            </Redondo>
          )}
        </div>
        <button type="button" onClick={() => celular.current?.desconectar()} className="boton-cristal h-14 w-full text-[16px]">
          Desconectar
        </button>
      </div>
    </main>
  );
}

function Aviso({ titulo, cuerpo, children }: { titulo: string; cuerpo: string; children?: ReactNode }) {
  return (
    <main
      className="flex min-h-dvh flex-col bg-noche px-6 text-tinta"
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 24px)", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
    >
      <p className="flex items-center gap-2.5">
        <Isotipo size={20} />
        <span className="text-[16px] font-medium tracking-[-0.02em]">liveguide</span>
        <span className="dato text-tinta-2">Cámara</span>
      </p>
      <div className="my-auto py-10">
        <h1 className="text-[clamp(32px,9vw,44px)] leading-[1.02] font-extralight tracking-[-0.04em] text-balance">{titulo}</h1>
        <p className="mt-4 max-w-[38ch] text-[16px] leading-relaxed text-tinta-2">{cuerpo}</p>
      </div>
      <div>{children}</div>
    </main>
  );
}

function Redondo({
  etiqueta,
  titulo,
  alClic,
  children,
  encendido = false,
  inactivo = false,
  tachado = false,
}: {
  etiqueta: string;
  titulo: string;
  alClic: () => void;
  children: ReactNode;
  encendido?: boolean;
  inactivo?: boolean;
  tachado?: boolean;
}) {
  return (
    <button type="button" onClick={alClic} disabled={inactivo} aria-label={titulo} aria-pressed={encendido} className="flex w-[84px] flex-col items-center gap-1.5 disabled:opacity-55">
      <span className={`relative grid size-[68px] place-items-center rounded-full border transition-colors ${encendido ? "border-tinta bg-tinta text-noche" : "glass-oscuro text-tinta"}`}>
        {children}
        {tachado && <span className="absolute h-px w-9 rotate-45 bg-current" />}
      </span>
      <span className="text-[12px] leading-none text-tinta [text-shadow:0_1px_6px_rgb(0_0_0/0.9)]">{etiqueta}</span>
    </button>
  );
}

function Linterna() {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 3h8v3.5l-2 3V20a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V9.5l-2-3zM8 6.5h8M12 12.5v2" />
    </svg>
  );
}
