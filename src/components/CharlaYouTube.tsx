"use client";

import { useEffect, useRef, useState } from "react";
import type { Segmento } from "@/lib/segmento";
import { Subtitulador } from "@/lib/vivo";
import { escucharPestana, leerLinkYoutube } from "@/lib/youtube";

type Estado = "inactivo" | "permiso" | "activo";

const YOUTUBE = "https://www.youtube-nocookie.com";

/**
 * Probar el motor con una charla de YouTube: el video suena en esta pestaña y el
 * reconocimiento de voz del navegador la escucha en vivo, como si fuera el speaker.
 */
export function CharlaYouTube({
  bloqueado,
  alEmpezar,
  alFrase,
  alParcial,
  alTerminar,
  log,
}: {
  bloqueado: boolean;
  alEmpezar: () => void;
  alFrase: (s: Segmento) => void;
  alParcial: (texto: string) => void;
  /** La charla se detuvo: todas las frases que se escucharon. */
  alTerminar: (segmentos: Segmento[]) => void;
  log: (texto: string, tipo?: "info" | "error") => void;
}) {
  const [link, setLink] = useState("");
  const [estado, setEstado] = useState<Estado>("inactivo");
  const marco = useRef<HTMLIFrameElement>(null);
  const cortar = useRef<(() => void) | null>(null);
  const video = leerLinkYoutube(link);

  useEffect(() => () => cortar.current?.(), []);

  const decir = (mensaje: object) => marco.current?.contentWindow?.postMessage(JSON.stringify(mensaje), YOUTUBE);
  const ordenar = (func: "playVideo" | "pauseVideo") => decir({ event: "command", func, args: [] });

  /** Una orden que llega antes de que el reproductor esté listo se pierde: se insiste hasta que confirma. */
  const darPlay = () => {
    let intentos = 0;
    const insistir = () => {
      if (++intentos > 15) return parar();
      decir({ event: "listening", id: 1, channel: "widget" });
      ordenar("playVideo");
    };
    const alMensaje = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE || typeof e.data !== "string") return;
      try {
        if (JSON.parse(e.data)?.info?.playerState === 1) parar();
      } catch {}
    };
    const reloj = setInterval(insistir, 1000);
    const parar = () => {
      clearInterval(reloj);
      window.removeEventListener("message", alMensaje);
    };
    window.addEventListener("message", alMensaje);
    insistir();
    return parar;
  };

  const empezar = async () => {
    setEstado("permiso");
    try {
      const { pista, cerrar } = await escucharPestana();
      const frases: Segmento[] = [];
      alEmpezar();
      const sub = new Subtitulador(`youtube-${Date.now()}`, {
        alParcial,
        alFinal: (s) => {
          frases.push(s);
          alFrase(s);
        },
        alError: (m) => log(m, "error"),
      });
      let pararPlay = () => {};
      const detener = () => {
        if (cortar.current !== detener) return;
        cortar.current = null;
        pararPlay();
        sub.detener();
        cerrar();
        ordenar("pauseVideo");
        setEstado("inactivo");
        alTerminar(frases);
      };
      cortar.current = detener;
      pista.onended = detener; // «Dejar de compartir» de Chrome
      sub.iniciar(performance.now(), pista);
      pararPlay = darPlay();
      setEstado("activo");
      log("Escuchando el video. Si no arrancó solo, dale play.");
    } catch (e) {
      setEstado("inactivo");
      const err = e as Error;
      log(err.name === "NotAllowedError" ? "YouTube: hace falta permitir compartir esta pestaña." : `YouTube: ${err.message}`, "error");
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          className="campo min-w-0 flex-1"
          type="url"
          aria-label="Link de una charla de YouTube"
          placeholder="Pegá un link de YouTube"
          value={link}
          disabled={estado !== "inactivo"}
          onChange={(e) => setLink(e.target.value)}
        />
        <button
          className={video && estado === "inactivo" ? "boton-primario" : "boton"}
          disabled={!video || estado === "permiso" || (bloqueado && estado === "inactivo")}
          onClick={() => (estado === "activo" ? cortar.current?.() : void empezar())}
        >
          {estado === "activo" ? "● Detener" : estado === "permiso" ? "Permiso…" : "Escuchar"}
        </button>
      </div>
      {link.trim() && !video && <p className="text-xs text-red-300">Ese link no parece de un video de YouTube.</p>}
      {video && (
        <iframe
          ref={marco}
          key={`${video.id}-${video.desdeS}`}
          title="Charla de YouTube"
          className="aspect-video w-full rounded-xl border border-linea"
          src={`${YOUTUBE}/embed/${video.id}?enablejsapi=1&playsinline=1&rel=0&start=${video.desdeS}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      {video && estado === "inactivo" && (
        <p className="text-xs text-white/50">Chrome va a pedir compartir esta pestaña: aceptá con el audio prendido.</p>
      )}
    </div>
  );
}
