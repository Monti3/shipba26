"use client";

import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { COLOR_CLARO, COLOR_OSCURO, geometriaQr, origenLocal, urlCorta } from "@/lib/qr/qr";
import { senalDisponible } from "@/lib/camara/senal";
import { Cerrar, CRISTAL, PRINCIPAL, reloj, Tecla } from "./comun";
import type { CamaraCelular } from "./useCamaraCelular";

type Props = {
  celular: CamaraCelular;
  enVivo: boolean;
  /** Por dónde se transcribe: el reconocimiento del navegador siempre usa el micrófono de la PC. */
  transcripcion: "navegador" | "servidor" | "elevenlabs" | null;
};

const sinCambios = () => () => {};
const RESPALDO = (process.env.NEXT_PUBLIC_SITE_URL || "").trim() || null;

/**
 * «Usar la cámara del celular»: el QR privado del speaker y el estado del emparejamiento.
 * Es una ficha chica sobre la pantalla (no la pantalla completa del QR del público), para
 * que no se confundan: este QR no se proyecta ni viaja a los celulares del público.
 */
export function PanelCamaraCelular({ celular, enVivo, transcripcion }: Props) {
  const { vista } = celular;
  const origenPagina = useSyncExternalStore(sinCambios, () => window.location.origin, () => null);
  const base = origenPagina && origenLocal(origenPagina) && RESPALDO ? RESPALDO : origenPagina;
  const url = vista.token && base ? `${base.replace(/\/+$/, "")}/camara/${vista.token}` : null;
  const [ahora, setAhora] = useState(() => Date.now());
  const cerrar = useEffectEvent(() => celular.cerrar());

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", tecla);
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => {
      window.removeEventListener("keydown", tecla);
      clearInterval(id);
    };
  }, []);

  const quedan = vista.venceMs ? Math.max(0, Math.ceil((vista.venceMs - ahora) / 1000)) : 0;
  const conectado = vista.fase === "activa" || vista.fase === "reintentando" || vista.fase === "caida";
  const sinServicio = !senalDisponible();
  const paso: "privado" | "qr" | "confirmar" | "conectando" | "conectado" | "fin" =
    conectado ? "conectado" : vista.fase === "por-confirmar" ? "confirmar" : vista.fase === "conectando" ? "conectando" : vista.fase === "esperando" || vista.fase === "generando" ? "qr" : vista.fase === "apagada" && enVivo ? "privado" : "fin";

  return (
    <div role="dialog" aria-modal="true" aria-label="Usar la cámara del celular" className="absolute inset-0 z-[70] grid place-items-center overflow-y-auto bg-noche/85 p-4">
      <div className="plano relative grid w-full max-w-[760px] gap-8 rounded-[32px] p-7 md:grid-cols-[248px_minmax(0,1fr)] md:p-9">
        <button type="button" onClick={celular.cerrar} aria-label="Cerrar" className="absolute top-4 right-4 flex h-10 items-center gap-2 rounded-full pr-2 pl-3 text-tinta-2 transition-colors hover:bg-white/10 hover:text-tinta">
          <Tecla>Esc</Tecla>
          <Cerrar />
        </button>

        {/* Izquierda: el QR, o lo que llega del celular. */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative grid aspect-square w-full max-w-[248px] place-items-center overflow-hidden rounded-[22px] border border-white/12 bg-noche">
            {paso === "qr" && url ? (
              <QrPrivado url={url} />
            ) : paso === "conectado" && celular.conVideo ? (
              <Miniatura stream={celular.conVideo} />
            ) : (
              <Telefono activo={paso === "conectando" || paso === "confirmar"} />
            )}
          </div>
          <p className="dato min-h-4 text-center text-tinta-2">
            {paso === "qr" && vista.venceMs ? `Vence en ${reloj(quedan)}` : paso === "conectado" ? (vista.dispositivo ?? "Celular") : paso === "privado" ? "QR oculto" : ""}
          </p>
        </div>

        {/* Derecha: qué está pasando y qué se puede hacer. */}
        <div className="flex min-w-0 flex-col">
          <p className="dato text-tinta-2">Solo para vos</p>
          <h2 className="mt-2 pr-16 text-[30px] leading-[1.02] font-extralight tracking-[-0.035em]">
            {paso === "conectado" ? "Tu celular es la cámara" : paso === "confirmar" ? "¿Es tu celular?" : "Usar la cámara del celular"}
          </h2>

          {paso === "privado" && (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">Este QR es privado: quien lo escanee puede poner su cámara en tu charla. Si esta pantalla se está proyectando, el público lo vería.</p>
              <Nota>Mostralo solo si esta pantalla la ves vos. Vale para un único celular y vence en cinco minutos.</Nota>
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={celular.generar} disabled={sinServicio} className={`${PRINCIPAL} h-12 px-6`}>
                  Mostrar el QR privado
                </button>
              </div>
            </>
          )}

          {paso === "qr" && (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">Escanealo con la cámara del teléfono. Se abre una página, tocás «Conectar cámara» y listo: no hace falta instalar nada.</p>
              <Nota>No lo proyectes ni lo compartas. Empareja un solo celular; el QR del público es otro.</Nota>
              {url && origenLocal(url) && <p className="mt-3 text-[13px] leading-snug text-vivo">Apunta a {urlCorta(base ?? "")}: desde un celular no abre. Entrá al estudio por la dirección pública.</p>}
              <Estado texto={vista.aviso ?? vista.texto} pulso={!vista.aviso} />
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={celular.generar} className={`${CRISTAL} h-11 px-5 text-[14px]`}>
                  Generar otro QR
                </button>
              </div>
            </>
          )}

          {paso === "confirmar" && (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">
                <span className="text-tinta">{vista.dispositivo ?? "Un celular"}</span> escaneó tu QR y quiere ser la cámara de la charla. Aceptalo solo si lo tenés en la mano.
              </p>
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={() => celular.confirmar(true)} className={`${PRINCIPAL} h-12 px-6`}>
                  Sí, conectar
                </button>
                <button type="button" onClick={() => celular.confirmar(false)} className={`${CRISTAL} h-12 px-5`}>
                  No es mío
                </button>
              </div>
            </>
          )}

          {paso === "conectando" && (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">El QR ya se usó y no sirve para nadie más. Falta que llegue el video.</p>
              <Estado texto={vista.texto} pulso />
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={celular.desconectar} className={`${CRISTAL} h-11 px-5 text-[14px]`}>
                  Cancelar
                </button>
              </div>
            </>
          )}

          {paso === "conectado" && (
            <>
              <Estado texto={vista.texto} pulso={vista.fase !== "activa"} lleno={vista.fase === "activa"} />
              <div className="mt-5 flex flex-col divide-y divide-white/10 border-y border-white/10">
                <Renglon titulo="Cámara que sale">
                  <span className="flex rounded-full border border-white/15 p-0.5" role="group" aria-label="Cámara que sale">
                    {(["celular", "local"] as const).map((cual) => (
                      <button
                        key={cual}
                        type="button"
                        aria-pressed={celular.origen === cual}
                        disabled={cual === "celular" && !celular.conVideo}
                        onClick={() => celular.elegir(cual)}
                        className={`h-8 rounded-full px-3.5 text-[13px] transition-colors disabled:text-tinta-3 ${celular.origen === cual ? "bg-tinta text-noche" : "text-tinta-2 hover:text-tinta"}`}
                      >
                        {cual === "celular" ? "Celular" : "PC"}
                      </button>
                    ))}
                  </span>
                </Renglon>
                <Renglon titulo="Micrófono del celular" detalle={!vista.celularConMicrofono ? "El celular no dio permiso de micrófono." : celular.audio && transcripcion === "navegador" ? "Va a los reels. Los subtítulos siguen con el micrófono de la PC." : celular.audio && vista.silenciado ? "Está silenciado desde el celular." : null}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={celular.audio}
                    aria-label="Usar el micrófono del celular"
                    disabled={!vista.celularConMicrofono}
                    onClick={() => celular.usarAudio(!celular.audio)}
                    className={`relative h-7 w-12 rounded-full border transition-colors disabled:opacity-40 ${celular.audio ? "border-tinta bg-tinta" : "border-white/25 bg-transparent"}`}
                  >
                    <span className={`absolute top-1/2 size-5 -translate-y-1/2 rounded-full transition-[left] ${celular.audio ? "left-[23px] bg-noche" : "left-[3px] bg-tinta-2"}`} />
                  </button>
                </Renglon>
              </div>
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={celular.cerrar} className={`${PRINCIPAL} h-12 px-6`}>
                  Listo
                </button>
                <button type="button" onClick={celular.desconectar} className={`${CRISTAL} h-12 px-5`}>
                  Desconectar el celular
                </button>
              </div>
            </>
          )}

          {paso === "fin" && (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-tinta-2">
                {sinServicio
                  ? "El emparejamiento usa Supabase Realtime y no está configurado en este deploy."
                  : vista.fase === "vencido"
                    ? "El QR venció sin que nadie lo escanee. Dura cinco minutos."
                    : (vista.aviso ?? "Generá un QR privado y escanealo con tu teléfono.")}
              </p>
              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <button type="button" onClick={celular.generar} disabled={sinServicio} className={`${PRINCIPAL} h-12 px-6`}>
                  {vista.fase === "vencido" ? "Generar otro QR" : "Generar QR privado"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function QrPrivado({ url }: { url: string }) {
  // Sin isotipo y con corrección M: se escanea de cerca, y con menos módulos entra el token.
  const g = useMemo(() => geometriaQr(url, { nivel: "M", isotipo: false }), [url]);
  return (
    <svg viewBox={`0 0 ${g.lado} ${g.lado}`} role="img" aria-label="QR privado para emparejar tu celular" data-qr-privado className="h-full w-full">
      <rect width={g.lado} height={g.lado} fill={COLOR_CLARO} />
      <path d={g.d} fill={COLOR_OSCURO} shapeRendering="crispEdges" />
    </svg>
  );
}

function Miniatura({ stream }: { stream: MediaStream }) {
  return (
    <video
      ref={(el) => {
        if (el && el.srcObject !== stream) el.srcObject = stream;
      }}
      autoPlay
      muted
      playsInline
      aria-label="Lo que manda el celular"
      className="h-full w-full object-cover"
    />
  );
}

/** Motivo del panel cuando no hay QR a la vista: un teléfono con el anillo punteado de «en camino». */
function Telefono({ activo }: { activo: boolean }) {
  return (
    <svg viewBox="0 0 120 120" className="size-[58%] text-tinta-2" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
      <circle cx="60" cy="60" r="56" strokeDasharray="2 7" className={activo ? "origin-center animate-[spin_14s_linear_infinite]" : ""} />
      <rect x="42" y="26" width="36" height="68" rx="8" className="text-tinta" stroke="currentColor" />
      <circle cx="60" cy="42" r="5" className="text-tinta" stroke="currentColor" />
      <path d="M55 84h10" className="text-tinta" stroke="currentColor" />
    </svg>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 flex items-start gap-2.5 text-[13px] leading-snug text-tinta">
      <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full border border-tinta">
        <span className="h-1.5 w-px bg-current" />
      </span>
      {children}
    </p>
  );
}

function Estado({ texto, pulso = false, lleno = false }: { texto: string; pulso?: boolean; lleno?: boolean }) {
  if (!texto) return null;
  return (
    <p role="status" data-estado-celular className="mt-5 flex items-center gap-2.5 text-[14px] text-tinta">
      <span className={`size-2 shrink-0 rounded-full ${lleno ? "bg-tinta" : "bg-tinta-3"} ${pulso ? "animate-pulse" : ""}`} />
      {texto}
    </p>
  );
}

function Renglon({ titulo, detalle, children }: { titulo: string; detalle?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block text-[15px] text-tinta">{titulo}</span>
        {detalle && <span className="mt-0.5 block text-[12px] leading-snug text-tinta-2">{detalle}</span>}
      </span>
      {children}
    </div>
  );
}
