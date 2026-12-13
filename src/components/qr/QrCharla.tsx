"use client";

import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Aura } from "@/design/aura/Aura";
import { COLOR_CLARO, COLOR_LIMA, COLOR_OSCURO, geometriaQr, medidasIsotipo, origenLocal, urlCharla, urlCorta } from "@/lib/qr/qr";
import estilos from "./QrCharla.module.css";

/**
 * QR para entrar a la charla desde el celular (/s/<CODIGO>), pensado para un auditorio:
 * proyectado a 10–20 m, con poca luz o el proyector lavado.
 *
 * - QR versión 4 con corrección Q, zona silenciosa de 4 módulos y negro sobre blanco pleno.
 *   El isotipo del centro tapa < 5 % de los módulos (medido en `src/lib/qr/qr.test.ts`).
 * - Al lado, el código en letras grandes y la URL corta para quien no puede escanear.
 * - Se mide contra su contenedor: llena lo que le den.
 *
 * Uso:
 *   <QrCharla codigo="KQXTR" variante="proyector" />   // el contenedor define el tamaño (p. ej. h-dvh)
 *   <QrCharla codigo={codigo} />                       // compacta, para un panel lateral (hasta 340 px)
 */
export type PropsQrCharla = {
  /** Código de la charla: 5 letras A–Z sin I, L ni O (ver `nuevoCodigo` en `lib/publico`). */
  codigo: string;
  /**
   * Origen público al que apunta el QR, p. ej. "https://liveguide.app".
   * Si falta: el origen real del navegador (window.location.origin); `NEXT_PUBLIC_SITE_URL`
   * queda de respaldo si el navegador está en localhost. La dirección se muestra sin «https://».
   */
  origen?: string;
  /**
   * "proyector": llena su contenedor (pantalla completa en el escenario), QR a la izquierda y código gigante.
   * "compacta" (por defecto): columna angosta para un panel lateral.
   */
  variante?: "proyector" | "compacta";
  /** Isotipo en el centro del QR. Apagarlo gana ~5 % de distancia de lectura. Por defecto: sí. */
  isotipo?: boolean;
  /** Solo proyector: aura de marca detrás del QR. Por defecto: sí. */
  aura?: boolean;
  /** Solo compacta: botones «Proyectar» (abre /vivo/qr en otra ventana) y «Copiar enlace». Por defecto: sí. */
  acciones?: boolean;
  className?: string;
};

const sinCambios = () => () => {};
/** Respaldo configurable (sin dominio fijo en el código): solo se usa si el navegador no sirve. */
const RESPALDO = (process.env.NEXT_PUBLIC_SITE_URL || "").trim() || null;

/**
 * Origen al que apunta el QR: siempre el real del navegador (window.location.origin).
 * `NEXT_PUBLIC_SITE_URL` es solo respaldo: antes de hidratar y cuando el navegador está
 * en localhost (un celular no puede abrir eso).
 */
function useOrigen(origen?: string): string | null {
  const ventana = useSyncExternalStore(
    sinCambios,
    () => window.location.origin,
    () => null,
  );
  if (origen) return origen;
  if (ventana && !origenLocal(ventana)) return ventana;
  return RESPALDO || ventana;
}

function DibujoQr({ url, isotipo, rotulo }: { url: string; isotipo: boolean; rotulo: string }) {
  const g = useMemo(() => geometriaQr(url, { isotipo }), [url, isotipo]);
  const m = g.isotipo && medidasIsotipo(g.isotipo);
  const paso = m ? (2 * Math.PI * m.anillo) / 16 : 0;
  return (
    <svg viewBox={`0 0 ${g.lado} ${g.lado}`} role="img" aria-label={rotulo}>
      <rect width={g.lado} height={g.lado} fill={COLOR_CLARO} />
      <path d={g.d} fill={COLOR_OSCURO} shapeRendering="crispEdges" />
      {m && (
        <>
          <circle cx={m.cx} cy={m.cy} r={m.disco} fill={COLOR_OSCURO} />
          <circle cx={m.cx} cy={m.cy} r={m.anillo} fill="none" stroke={COLOR_CLARO} strokeWidth={m.trazo} strokeDasharray={`${paso * 0.45} ${paso * 0.55}`} />
          <circle cx={m.cx} cy={m.cy} r={m.nucleo} fill={COLOR_LIMA} />
        </>
      )}
    </svg>
  );
}

function Isotipo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.6" />
      <circle cx="12" cy="12" r="4" fill="var(--color-lima)" />
    </svg>
  );
}

export function QrCharla({ codigo, origen, variante = "compacta", isotipo = true, aura = true, acciones = true, className = "" }: PropsQrCharla) {
  const base = useOrigen(origen);
  const url = base ? urlCharla(codigo, base) : null;
  const corta = url ? urlCorta(url) : null;
  const prefijo = corta ? corta.slice(0, corta.length - codigo.length) : null;
  const [copiado, setCopiado] = useState(false);

  const placa = <div className={estilos.placa}>{url && <DibujoQr url={url} isotipo={isotipo} rotulo={`QR para entrar a la charla ${codigo}`} />}</div>;
  const letras = (
    <p className={estilos.codigo} aria-label={`Código ${codigo.split("").join(" ")}`}>
      {codigo}
    </p>
  );
  const direccion = corta && prefijo && (
    <p className={estilos.url} style={{ "--n": corta.length } as CSSProperties}>
      {prefijo}
      <b>{codigo}</b>
    </p>
  );

  if (variante === "proyector") {
    return (
      <section className={`${estilos.proyector} ${className}`} aria-label="Entrar a la charla desde el celular">
        <div className={estilos.escena}>
          <div className={estilos.ladoQr}>
            {aura && <Aura palette="acido" seed={0.7} depth={0.35} speed={0.6} className={estilos.aura} />}
            {placa}
          </div>
          <div className={estilos.texto}>
            <p className={estilos.marca}>
              <Isotipo />
              liveguide
            </p>
            <h1 className={estilos.titulo}>
              Seguila en{" "}
              <br />
              tu celular.
            </h1>
            <p className={estilos.bajada}>Apuntá la cámara al código. Sin cuenta, sin app.</p>
            <div className={estilos.manual}>
              <p className={estilos.rotulo}>¿No escanea? Escribí esta dirección</p>
              {direccion}
              {letras}
            </div>
          </div>
        </div>
        {base && origenLocal(base) && (
          <p className={estilos.aviso} role="alert">
            Este QR apunta a {urlCorta(base)}: desde un celular no abre. Usá la dirección pública.
          </p>
        )}
      </section>
    );
  }

  const copiar = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {
      /* sin permiso de portapapeles: la dirección queda a la vista */
    }
  };

  return (
    <section className={`${estilos.compacta} ${className}`} aria-label="Entrar a la charla desde el celular">
      <div className={estilos.cuerpo}>
        {placa}
        <div>
          <p className="dato mb-2 text-tinta-3">Código de la charla</p>
          {letras}
        </div>
        {direccion}
        {base && origenLocal(base) && <p className="text-[12px] leading-snug text-vivo">Apunta a {urlCorta(base)}: desde un celular no abre.</p>}
        {acciones && (
          <div className={estilos.acciones}>
            <a className={estilos.accionPrincipal} href={`/vivo/qr?codigo=${codigo}`} target="_blank" rel="noreferrer">
              Proyectar
            </a>
            <button type="button" className={estilos.accion} onClick={copiar} disabled={!url}>
              <span aria-live="polite">{copiado ? "Copiado" : "Copiar enlace"}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
