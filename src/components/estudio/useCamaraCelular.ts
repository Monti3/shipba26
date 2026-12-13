"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnfitrionCamara, type VistaAnfitrion } from "@/lib/camara/anfitrion";
import { cuentasSupabase } from "@/lib/camara/cuenta";
import type { FuenteCamara, OrigenCamara } from "@/lib/camara/fuente";

const APAGADA: VistaAnfitrion = {
  fase: "apagada",
  texto: "",
  token: null,
  venceMs: null,
  dispositivo: null,
  resolucion: null,
  frente: null,
  celularConMicrofono: false,
  silenciado: false,
  aviso: null,
};

export type CamaraCelular = ReturnType<typeof useCamaraCelular>;

/**
 * La cámara del celular vista desde el estudio: el panel con el QR privado, el estado del
 * emparejamiento y el cambio de fuente. El video entra por `FuenteCamara`; acá solo se
 * decide y se avisa.
 */
export function useCamaraCelular(o: { fuente: FuenteCamara; enVivo: boolean; log: (texto: string, tipo?: "info" | "error") => void }) {
  const { fuente, log } = o;
  const [vista, setVista] = useState<VistaAnfitrion>(APAGADA);
  const [abierto, setAbierto] = useState(false);
  const [origen, setOrigen] = useState<OrigenCamara>("local");
  const [conVideo, setConVideo] = useState<MediaStream | null>(null);
  const [audio, setAudio] = useState(false);
  /** Aviso pasajero sobre el escenario: se conectó, se cortó, volvió. */
  const [aviso, setAviso] = useState<string | null>(null);
  const anfitrion = useRef<AnfitrionCamara | null>(null);
  const enVivo = useRef(o.enVivo);
  const quiereAudio = useRef(false);
  const estuvoCaida = useRef(false);
  useEffect(() => void (enVivo.current = o.enVivo), [o.enVivo]);

  const obtener = useCallback(() => {
    anfitrion.current ??= new AnfitrionCamara({
      cuentas: cuentasSupabase,
      pideConfirmar: () => enVivo.current,
      quiereAudio: () => quiereAudio.current,
      al: {
        vista: setVista,
        log,
        stream: (s, motivo) => {
          fuente.ponerCelular(s);
          setConVideo(s);
          setOrigen(fuente.origen());
          if (s) {
            setAviso(estuvoCaida.current ? "Volvió el celular: de nuevo con su cámara." : "Cámara del celular activa.");
            estuvoCaida.current = false;
            // En vivo el panel se corre solo: el speaker sigue con la charla.
            if (enVivo.current) setAbierto(false);
          } else if (motivo === "caida") {
            estuvoCaida.current = true;
            setAviso("Se cortó el celular: volví a la cámara de la PC. Sigo reintentando.");
          } else {
            estuvoCaida.current = false;
            setAviso("El celular se desconectó: volví a la cámara de la PC.");
          }
        },
      },
    });
    return anfitrion.current;
  }, [fuente, log]);

  useEffect(() => () => anfitrion.current?.desconectar(), []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 7000);
    return () => clearTimeout(t);
  }, [aviso]);

  const generar = useCallback(() => void obtener().generar(), [obtener]);

  return {
    vista,
    abierto,
    origen,
    /** El video que llega del celular (para la miniatura del panel), o null. */
    conVideo,
    audio,
    aviso,
    abrir: () => {
      setAbierto(true);
      // En la preparación el QR sale directo; en vivo primero se avisa que es privado.
      if (!enVivo.current && ["apagada", "vencido", "error"].includes(obtener().vista().fase)) generar();
    },
    cerrar: () => {
      setAbierto(false);
      // Un QR que nadie escaneó no queda vivo con el panel cerrado.
      if (["esperando", "generando", "vencido", "error"].includes(anfitrion.current?.vista().fase ?? "")) anfitrion.current?.desconectar();
    },
    generar,
    confirmar: (acepta: boolean) => anfitrion.current?.confirmar(acepta),
    desconectar: () => anfitrion.current?.desconectar(),
    /** Cambio en caliente entre la cámara de la PC y la del celular. */
    elegir: (cual: OrigenCamara) => {
      fuente.preferir(cual);
      setOrigen(fuente.origen());
    },
    usarAudio: (si: boolean) => {
      quiereAudio.current = si;
      setAudio(si);
      anfitrion.current?.usarAudio(si);
      fuente.usarAudioCelular(si);
    },
  };
}
