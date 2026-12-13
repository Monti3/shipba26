"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  navegar as moverSlide,
  posicion,
  SILENCIO_PROYECCION_MS,
  slideProyectada,
  type Direccion,
  type EstadoLienzo,
  type Paleta,
  type Pantalla,
} from "@/core";
import type { FotoVisual } from "@/core/dominio/visual";
import {
  abrirCanalPresentacion,
  abrirVentana,
  alCambiarPantallaCompleta,
  enPantallaCompleta,
  entrarPantallaCompleta,
  salirPantallaCompleta,
  type CanalPresentacion,
} from "@/core/adaptadores";

export type Destino = { tipo: "ventana"; nombre: string } | { tipo: "aqui" };

export type Presentacion = {
  /** Dónde se está presentando; null = no se presenta. */
  destino: Destino | null;
  /** La ventana de proyección contestó (solo para tipo «ventana»). */
  conectada: boolean;
  eligiendo: boolean;
  elegir: (abierto: boolean) => void;
  /** Llamar dentro del clic: abre la ventana sin que la frene el bloqueador. */
  presentarEn: (pantalla: Pantalla | null, nombre: string) => boolean;
  presentarAqui: () => void;
  detener: () => void;
  fijada: string | null;
  navegar: (hacia: Direccion) => void;
  /** «3 de 7» de la slide proyectada. */
  posicion: ReturnType<typeof posicion>;
  /** El tablero con la slide proyectada como actual: lo que muestran estudio y proyección. */
  lienzoProyectado: EstadoLienzo;
};

type Entrada = {
  lienzo: EstadoLienzo;
  paleta: Paleta;
  parciales: Record<string, string>;
  vivo: boolean;
  codigo: string | null;
  qr: boolean;
  baseV2: boolean;
  /** Escena del motor V2, o null con V1. */
  visual: FotoVisual | null;
};

const ES_CAMPO = "input, textarea, select, [contenteditable='true']";

/**
 * Modo presentación, lado del estudio. Como en cualquier software de presentaciones:
 * P elige la pantalla, ←/→ (o el control remoto) mueven la slide y Esc sale.
 * La proyección es otra ventana (`/vivo/presentacion`) que recibe todo por BroadcastChannel,
 * o esta misma pantalla a pantalla completa si hay una sola.
 */
export function usePresentacion(e: Entrada): Presentacion {
  const [destino, setDestino] = useState<Destino | null>(null);
  const [conectada, setConectada] = useState(false);
  const [eligiendo, setEligiendo] = useState(false);
  const [fijada, setFijada] = useState<string | null>(null);
  // Recursos del navegador (no estado de la charla): la ventana abierta, el canal y el último latido.
  const ventana = useRef<Window | null>(null);
  const canal = useRef<CanalPresentacion | null>(null);
  const ultimoLatido = useRef(0);

  const proyectada = slideProyectada(e.lienzo, fijada);
  const lienzoProyectado = useMemo(() => (proyectada === e.lienzo.actual ? e.lienzo : { ...e.lienzo, actual: proyectada }), [e.lienzo, proyectada]);

  // Con una slide anterior elegida se proyecta esa slide, no la escena viva.
  const visual = fijada ? null : e.visual;
  const foto = useEffectEvent(() => ({ lienzo: lienzoProyectado, paleta: e.paleta, fijada, codigo: e.codigo, qr: e.qr, vivo: e.vivo, baseV2: e.baseV2, visual }));
  const navegar = useCallback((hacia: Direccion) => setFijada((f) => moverSlide(e.lienzo, f, hacia)), [e.lienzo]);
  const alNavegar = useEffectEvent((hacia: Direccion) => navegar(hacia));

  // El canal vive lo que vive el estudio. Si el estudio se recarga, la proyección abierta
  // sigue latiendo y se reengancha sola.
  useEffect(() => {
    const c = abrirCanalPresentacion((m) => {
      if (m.tipo === "latido") {
        ultimoLatido.current = Date.now();
        setConectada(true);
        setDestino((d) => d ?? { tipo: "ventana", nombre: "otra ventana" });
        if (m.pedirFoto) c.enviar({ tipo: "foto", foto: foto() });
      } else if (m.tipo === "navegar") alNavegar(m.hacia);
      else if (m.tipo === "adios") {
        setConectada(false);
        setDestino((d) => (d?.tipo === "ventana" ? null : d));
      }
    });
    canal.current = c;
    // Si el estudio se recarga sin querer, la proyección NO se cierra: se queda con la última
    // slide y se reengancha al volver (sigue latiendo). Solo «Dejar de presentar» la cierra.
    // La ventana se cerró sin avisar (se colgó, se cerró el proceso): se nota por el silencio.
    const vigia = setInterval(() => {
      if (ultimoLatido.current && Date.now() - ultimoLatido.current > SILENCIO_PROYECCION_MS) {
        ultimoLatido.current = 0;
        setConectada(false);
        setDestino((d) => (d?.tipo === "ventana" ? null : d));
      }
    }, 1000);
    return () => {
      clearInterval(vigia);
      c.cerrar();
      canal.current = null;
    };
  }, []);

  // Cada cambio de lo que se ve viaja entero (es chico: la slide rica es un string).
  useEffect(() => {
    if (conectada) canal.current?.enviar({ tipo: "foto", foto: foto() });
  }, [conectada, lienzoProyectado, e.paleta, fijada, e.codigo, e.qr, e.vivo, e.baseV2, visual]);

  // El código a medio escribir de la slide proyectada, para el dibujo progresivo.
  const parcial = proyectada ? (e.parciales[proyectada] ?? null) : null;
  useEffect(() => {
    if (conectada && proyectada) canal.current?.enviar({ tipo: "parcial", id: proyectada, texto: parcial });
  }, [conectada, proyectada, parcial]);

  // Una slide fijada que desapareció (charla nueva) suelta la fijación.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fijada && !e.lienzo.slides[fijada]) setFijada(null);
  }, [fijada, e.lienzo]);

  const presentarEn = useCallback((pantalla: Pantalla | null, nombre: string) => {
    const v = abrirVentana("/vivo/presentacion", pantalla);
    if (!v) return false;
    ventana.current = v;
    setDestino({ tipo: "ventana", nombre });
    setEligiendo(false);
    return true;
  }, []);

  const presentarAqui = useCallback(() => {
    // Dentro del clic: pantalla completa del documento; la capa de proyección se monta encima.
    void entrarPantallaCompleta();
    setDestino({ tipo: "aqui" });
    setEligiendo(false);
  }, []);

  const detener = useCallback(() => {
    canal.current?.enviar({ tipo: "fin" });
    try {
      ventana.current?.close();
    } catch {}
    ventana.current = null;
    ultimoLatido.current = 0;
    setConectada(false);
    setEligiendo(false);
    setDestino((d) => {
      if (d?.tipo === "aqui" && enPantallaCompleta()) salirPantallaCompleta();
      return null;
    });
  }, []);

  // Presentando acá: salir de pantalla completa (Esc, gesto de macOS) es dejar de presentar.
  useEffect(() => {
    if (destino?.tipo !== "aqui") return;
    return alCambiarPantallaCompleta(() => {
      if (!enPantallaCompleta()) setDestino(null);
    });
  }, [destino]);

  // Teclado del estudio. P: elegir pantalla. Con algo proyectado: ←/→, Re Pág/Av Pág (lo que
  // mandan los controles remotos de presentaciones en Windows y macOS) y Fin para volver al vivo.
  const alTecla = useEffectEvent((ev: KeyboardEvent) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if ((ev.target as HTMLElement | null)?.closest?.(ES_CAMPO)) return;
    if (ev.key === "p" || ev.key === "P") {
      setEligiendo((v) => !v);
      return;
    }
    if (eligiendo || (!e.vivo && !destino)) return;
    const hacia: Direccion | null =
      ev.key === "ArrowLeft" || ev.key === "PageUp" ? "anterior" : ev.key === "ArrowRight" || ev.key === "PageDown" ? "siguiente" : ev.key === "End" ? "vivo" : null;
    if (!hacia) return;
    ev.preventDefault();
    navegar(hacia);
  });
  useEffect(() => {
    const fn = (ev: KeyboardEvent) => alTecla(ev);
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);

  return {
    destino,
    conectada,
    eligiendo,
    elegir: setEligiendo,
    presentarEn,
    presentarAqui,
    detener,
    fijada,
    navegar,
    posicion: posicion(e.lienzo, fijada),
    lienzoProyectado,
  };
}
