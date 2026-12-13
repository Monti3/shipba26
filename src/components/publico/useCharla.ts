"use client";

import { FotoVisual } from "@/core/dominio/visual";
import { useEffect, useRef, useState } from "react";
import {
  canalDe,
  supabase,
  type EstadoCharla,
  type Instantanea,
  type LienzoPublico,
  type ReelPublico,
  type Subtitulo,
} from "@/lib/publico";

/**
 * - conectando: abriendo el canal.
 * - esperando: el canal anda pero nadie contesta (la charla no empezó, o el código no existe).
 * - conectado: llegó algo del estudio.
 * - error: no hay canal (sin red, o Supabase caído).
 */
export type Conexion = "conectando" | "esperando" | "conectado" | "error";

/** Escucha el canal `charla:<codigo>` con el protocolo de src/lib/publico.ts. */
export function useCharla(codigo: string, alReelNuevo?: (r: ReelPublico) => void) {
  const [conexion, setConexion] = useState<Conexion>("conectando");
  const [estado, setEstado] = useState<EstadoCharla>({ vivo: false, inicio: null });
  const [lienzo, setLienzo] = useState<LienzoPublico | null>(null);
  const [reels, setReels] = useState<ReelPublico[]>([]);
  const [sub, setSub] = useState<Subtitulo>({ parcial: "", final: "" });
  const [intento, setIntento] = useState(0);
  const avisar = useRef(alReelNuevo);
  useEffect(() => {
    avisar.current = alReelNuevo;
  });

  useEffect(() => {
    function recibir(n: LienzoPublico | null) {
      const visualV1 = FotoVisual.safeParse(n?.visualV1).data;
      setLienzo((prev) => {
        const a = prev?.visualV1;
        if (a && visualV1 && (a.epoch > visualV1.epoch || (a.epoch === visualV1.epoch && a.rev > visualV1.rev)))
          return prev;
        return n ? { ...n, visualV1 } : null;
      });
    }
    const sb = supabase();
    if (!sb || !codigo) return;
    const canal = sb.channel(canalDe(codigo), { config: { broadcast: { self: false } } });
    const vivo = () => setConexion("conectado");
    canal
      .on("broadcast", { event: "instantanea" }, ({ payload }) => {
        const f = payload as Instantanea;
        setEstado(f.estado);
        recibir(f.lienzo);
        setReels(f.reels ?? []);
        setSub(f.sub ?? { parcial: "", final: "" });
        vivo();
      })
      .on("broadcast", { event: "estado" }, ({ payload }) => {
        setEstado(payload as EstadoCharla);
        vivo();
      })
      .on("broadcast", { event: "lienzo" }, ({ payload }) => {
        recibir(payload as LienzoPublico);
        vivo();
      })
      .on("broadcast", { event: "sub" }, ({ payload }) => {
        setSub(payload as Subtitulo);
        vivo();
      })
      .on("broadcast", { event: "reel" }, ({ payload }) => {
        const r = payload as ReelPublico;
        setReels((rs) => [r, ...rs.filter((x) => x.id !== r.id)]);
        avisar.current?.(r);
        vivo();
      });

    let espera: ReturnType<typeof setTimeout> | undefined;
    let insistir: ReturnType<typeof setInterval> | undefined;
    const hola = () => void canal.send({ type: "broadcast", event: "hola", payload: {} });
    canal.subscribe((s) => {
      if (s === "SUBSCRIBED") {
        hola();
        clearTimeout(espera);
        // Si nadie contesta, la charla todavía no empezó.
        espera = setTimeout(() => setConexion((c) => (c === "conectado" ? c : "esperando")), 2500);
        // Mientras tanto se vuelve a preguntar: el estudio contesta apenas abre el canal.
        clearInterval(insistir);
        insistir = setInterval(hola, 6000);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setConexion((c) => (c === "conectado" ? c : "error"));
    });

    // Al volver de la pantalla bloqueada el socket puede haber quedado viejo: pedir la foto de nuevo.
    const alVolver = () => document.visibilityState === "visible" && hola();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearTimeout(espera);
      clearInterval(insistir);
      document.removeEventListener("visibilitychange", alVolver);
      void sb.removeChannel(canal);
    };
  }, [codigo, intento]);

  return {
    conexion,
    estado,
    lienzo,
    reels,
    sub,
    reintentar: () => {
      setConexion("conectando");
      setIntento((n) => n + 1);
    },
  };
}

/** Reloj de la charla (mm:ss desde que arrancó). */
export function useCronometro(inicio: number | null): string | null {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!inicio) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [inicio]);
  if (!inicio) return null;
  const s = Math.max(0, Math.floor((ahora - inicio) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Compartir con la hoja nativa; si no hay, copiar el link. Devuelve qué pasó. */
export async function compartir(datos: {
  titulo: string;
  texto?: string;
  url: string;
}): Promise<"compartido" | "copiado" | "nada"> {
  try {
    if (navigator.share) {
      await navigator.share({ title: datos.titulo, text: datos.texto, url: datos.url });
      return "compartido";
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return "nada";
  }
  try {
    await navigator.clipboard.writeText(datos.url);
    return "copiado";
  } catch {
    return "nada";
  }
}
