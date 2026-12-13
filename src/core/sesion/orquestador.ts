import type { Brief } from "../dominio/brief";
import { LecturaSchema } from "../dominio/lectura";
import { lienzoPublico } from "../dominio/protocolo";
import type { Segmento } from "../dominio/segmento";
import { nuevoCodigo, type Modo } from "../dominio/sesion";
import { leerAvisoSlide } from "../dominio/slide";
import type { Puertos } from "../puertos";
import { crearStore, type Store } from "../store";
import { estadoInicial, type EstadoSesion } from "./estado";
import type { EfectoSesion, EventoSesion } from "./eventos";
import { estadoCharla, instantaneaDe, reelPublico } from "./proyecciones";
import { reducirSesion } from "./reducir";

/** Cada cuánto se vuelca al store el código de la slide rica que se está escribiendo. */
const CADA_PARCIAL_MS = 60;

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type SesionEnVivo = {
  store: Store<EstadoSesion, EventoSesion, EfectoSesion>;
  /** Sale en vivo: abre la sala, arranca voz y grabación. Devuelve el código de sala (null sin público). */
  iniciar(): string | null;
  terminar(): void;
  /** Vuelve a cero sin salir en vivo (laboratorio con charla grabada). */
  reiniciar(): void;
  /** Entrada de charla que no viene del micrófono (reproductor de una charla grabada). */
  recibirSegmento(segmento: Segmento): void;
  finDeCharla(): void;
  fijarBrief(brief: Brief): void;
  fijarModo(modo: Modo): void;
  /** Pasale cada `message` de window: si es el aviso de una slide, lo toma. */
  mensajeDeSlide(dato: unknown): void;
  nota(texto: string, nivel?: "info" | "error"): void;
  /** Suelta todo (al desmontar la pantalla). */
  destruir(): void;
};

/**
 * Orquestador: une el store con los puertos. Es deliberadamente tonto:
 * - traduce lo que pasa en los puertos a eventos;
 * - ejecuta los efectos que pide el reductor y devuelve el resultado como evento;
 * - publica al público lo que cambió.
 * No decide nada. Si acá aparece un `if` de negocio, va en el reductor.
 */
export function crearSesionEnVivo(p: Puertos, inicial: Partial<Pick<EstadoSesion, "brief" | "modo">> = {}): SesionEnVivo {
  const store = crearStore(reducirSesion, estadoInicial(inicial), { ahora: p.reloj.ahora });
  const despachar = store.despachar;

  const abortos = new Map<string, AbortController>();
  const vigias = new Map<string, () => void>();
  const videos = new Map<string, Blob>();
  const parciales = new Map<string, { version: number; texto: string }>();
  let volcado: (() => void) | null = null;
  let canalAbierto = false;
  let destruida = false;

  function cancelarRicas() {
    abortos.forEach((a) => a.abort());
    abortos.clear();
    vigias.forEach((cancelar) => cancelar());
    vigias.clear();
    parciales.clear();
  }

  function parcial(id: string, version: number, texto: string) {
    parciales.set(id, { version, texto });
    volcado ??= p.reloj.esperar(CADA_PARCIAL_MS, () => {
      volcado = null;
      const pendientes = [...parciales];
      parciales.clear();
      for (const [pid, v] of pendientes) despachar({ tipo: "rica/parcial", id: pid, ...v });
    });
  }

  function ejecutar(ef: EfectoSesion) {
    if (destruida) return;
    const e = store.obtener();
    switch (ef.tipo) {
      case "leer": {
        const t0 = p.reloj.ahora();
        const { generacion, tMs, ventana } = ef;
        p.motores[e.modo]
          .leer({ brief: e.brief, lienzo: e.lienzo, tMs, ventana, nuevo: ef.nuevo, segundos: ef.segundos })
          .then((cruda) => LecturaSchema.parse(cruda))
          .then(
            (lectura) => despachar({ tipo: "motor/lectura", generacion, lectura, tMs, ventana, ms: p.reloj.ahora() - t0 }),
            (err) => despachar({ tipo: "motor/lectura-fallo", generacion, error: mensaje(err) }),
          );
        return;
      }
      case "generar-rica": {
        const { id, version } = ef;
        const slide = e.lienzo.slides[id];
        if (!slide) return;
        abortos.get(id)?.abort();
        vigias.get(id)?.();
        const control = new AbortController();
        abortos.set(id, control);
        p.motores[e.modo]
          .generarRica({ slide, brief: e.brief, reintento: ef.reintento }, (texto) => parcial(id, version, texto), control.signal)
          .then(
            ({ html, ms }) => {
              if (control.signal.aborted) return;
              parciales.delete(id);
              despachar({ tipo: "rica/generada", id, version, html, ms });
            },
            (err) => {
              if (control.signal.aborted) return;
              parciales.delete(id);
              despachar({ tipo: "rica/fallo", id, version, error: mensaje(err), origen: "generacion" });
            },
          );
        return;
      }
      case "vigilar-prueba": {
        const { id, version } = ef;
        vigias.get(id)?.();
        vigias.set(
          id,
          p.reloj.esperar(ef.ms, () =>
            despachar({ tipo: "rica/fallo", id, version, error: "la slide no terminó de cargar", origen: "vencimiento" }),
          ),
        );
        return;
      }
      case "cancelar-ricas":
        cancelarRicas();
        return;
      case "cortar-reel":
        p.grabador.cortar(ef.titulo);
        return;
      case "subir-reel": {
        const video = videos.get(ef.id);
        const codigo = e.sesion.codigo;
        if (!video || !codigo) return despachar({ tipo: "reel/subida-fallo", id: ef.id, error: "sin video o sin sala" });
        const reel = e.reels.find((r) => r.id === ef.id);
        const t0 = p.reloj.ahora();
        p.clips
          .subir({ codigo, id: ef.id, tipo: reel?.tipo ?? video.type, video })
          .then(
            (url) =>
              url
                ? despachar({ tipo: "reel/subido", id: ef.id, url, ms: p.reloj.ahora() - t0 })
                : despachar({ tipo: "reel/subida-fallo", id: ef.id, error: "el almacenamiento no respondió" }),
            (err) => despachar({ tipo: "reel/subida-fallo", id: ef.id, error: mensaje(err) }),
          );
        return;
      }
    }
  }

  /* -------- público: se publica lo que cambió entre un estado y el siguiente -------- */
  let previo = store.obtener();
  function publicar() {
    const e = store.obtener();
    const antes = previo;
    previo = e;
    if (!canalAbierto) return;
    if (e.sesion !== antes.sesion) p.canal.publicar({ tipo: "estado", estado: estadoCharla(e) });
    if (e.voz.parcial !== antes.voz.parcial || e.voz.final !== antes.voz.final) {
      p.canal.publicar({ tipo: "subtitulo", subtitulo: { parcial: e.voz.parcial, final: e.voz.final } });
    }
    if (e.sesion.fase === "en-vivo" && (e.lienzo !== antes.lienzo || e.brief.paleta !== antes.brief.paleta)) {
      p.canal.publicar({ tipo: "lienzo", lienzo: lienzoPublico(e.lienzo, e.brief.paleta) });
    }
    if (e.reels !== antes.reels) {
      for (const r of e.reels) {
        const publico = reelPublico(r);
        if (publico && antes.reels.find((x) => x.id === r.id)?.estado !== "publicado") p.canal.publicar({ tipo: "reel", reel: publico });
      }
    }
  }

  const soltarEfectos = store.alEfecto(ejecutar);
  const soltarPublicacion = store.suscribir(publicar);

  function detenerCaptura(tituloFinal?: string) {
    p.voz.detener();
    p.grabador.detener(tituloFinal);
  }

  return {
    store,
    iniciar() {
      detenerCaptura();
      if (canalAbierto) p.canal.cerrar();
      videos.clear();
      const codigo = p.canal.disponible() ? nuevoCodigo(p.azar) : null;
      const id = `vivo-${p.reloj.ahora()}`;
      if (codigo) {
        p.canal.abrir(codigo, (conexion) => despachar({ tipo: "publico/conexion", conexion }));
        canalAbierto = true;
      }
      despachar({ tipo: "sesion/iniciada", id, codigo });
      if (canalAbierto) p.canal.publicar({ tipo: "instantanea", instantanea: instantaneaDe(store.obtener()) });
      p.grabador.iniciar((reel, video) => {
        videos.set(reel.id, video);
        despachar({ tipo: "reel/cortado", reel });
      });
      if (p.voz.disponible()) {
        p.voz.iniciar(id, {
          alParcial: (texto) => {
            p.grabador.parcial?.(texto);
            despachar({ tipo: "voz/parcial", texto });
          },
          alFinal: (segmento) => {
            p.grabador.anotar(segmento.text, segmento);
            despachar({ tipo: "voz/final", segmento });
          },
          alError: (m) => despachar({ tipo: "voz/error", mensaje: m }),
        });
      } else despachar({ tipo: "voz/error", mensaje: "Este navegador no tiene reconocimiento de voz." });
      return codigo;
    },
    terminar() {
      detenerCaptura("Cierre de la charla");
      despachar({ tipo: "sesion/terminada" });
    },
    reiniciar: () => despachar({ tipo: "sesion/reiniciada" }),
    recibirSegmento: (segmento) => despachar({ tipo: "voz/final", segmento }),
    finDeCharla: () => despachar({ tipo: "voz/fin" }),
    fijarBrief: (brief) => despachar({ tipo: "brief/cambiado", brief }),
    fijarModo: (modo) => despachar({ tipo: "modo/cambiado", modo }),
    mensajeDeSlide(dato) {
      const a = leerAvisoSlide(dato);
      if (!a || a.capa !== "rica") return;
      if (a.tipo === "listo") {
        vigias.get(a.id)?.();
        despachar({ tipo: "rica/lista", id: a.id, version: a.version });
      } else despachar({ tipo: "rica/fallo", id: a.id, version: a.version, error: a.detalle ?? "error", origen: "slide" });
    },
    nota: (texto, nivel) => despachar({ tipo: "registro/nota", texto, nivel }),
    destruir() {
      destruida = true;
      detenerCaptura();
      cancelarRicas();
      volcado?.();
      soltarEfectos();
      soltarPublicacion();
      if (canalAbierto) p.canal.cerrar();
      canalAbierto = false;
      videos.clear();
    },
  };
}
