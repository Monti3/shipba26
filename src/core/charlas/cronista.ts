import {
  huellaDeSlide,
  nuevoId,
  rutaDeClip,
  rutaDeMiniatura,
  slidesPorGuardar,
  type ReelGuardado,
  type SlideGuardada,
} from "../dominio/archivo";
import type { Paleta } from "../dominio/brief";
import type { EstadoLienzo, Slide } from "../dominio/slide";
import type { Reloj, RepositorioDeCharlas } from "../puertos";
import { crearStore, type Store } from "../store";

/**
 * Cronista: deja registro de la charla mientras pasa (cuentas, LG-29).
 *
 * El estudio le cuenta lo que ocurre (`empezar`, `tablero`, `reel`, `terminar`) y él lo guarda por
 * el puerto `RepositorioDeCharlas`, en orden y de a uno. Reglas:
 * - Nunca frena ni rompe la charla: si guardar falla, lo anota en su estado y la charla sigue.
 * - Sin cuenta no hay cronista activo: la charla queda solo en la pantalla, como siempre.
 * - Los ids nacen acá (UUID): repetir un guardado actualiza, no duplica.
 * - `terminar` espera a todo lo pendiente: cuando resuelve, lo que había hasta ahí está en el repositorio.
 *   Lo que llega después (el último reel, una slide interactiva que se estaba generando) se guarda igual.
 */

export type FaseCronista = "inactivo" | "abriendo" | "abierta" | "cerrando" | "cerrada" | "sin-guardar";

export type EstadoCronista = {
  fase: FaseCronista;
  /** Id de la charla en el repositorio (existe desde `empezar`, aunque todavía se esté creando). */
  charlaId: string | null;
  /** Guardados en camino. */
  pendientes: number;
  slides: number;
  reels: number;
  /** Último problema al guardar, en una línea para el speaker. Null si lo último salió bien. */
  error: string | null;
};

type EventoCronista =
  | { tipo: "empezo"; charlaId: string }
  | { tipo: "abrio" }
  | { tipo: "no-abrio"; error: string }
  | { tipo: "encolo" }
  | { tipo: "guardo"; slides?: number; reels?: number }
  | { tipo: "fallo"; error: string }
  | { tipo: "cierra" }
  | { tipo: "cerro" }
  | { tipo: "reinicio" };

export const cronistaInicial = (): EstadoCronista => ({ fase: "inactivo", charlaId: null, pendientes: 0, slides: 0, reels: 0, error: null });

export function reducirCronista(e: EstadoCronista, ev: EventoCronista): EstadoCronista {
  switch (ev.tipo) {
    case "empezo":
      return { ...cronistaInicial(), fase: "abriendo", charlaId: ev.charlaId, pendientes: 1 };
    case "abrio":
      return { ...e, fase: e.fase === "abriendo" ? "abierta" : e.fase, pendientes: Math.max(0, e.pendientes - 1) };
    case "no-abrio":
      // Sin fila de charla no se puede guardar nada más: el estudio sigue como sin cuenta.
      return { ...e, fase: "sin-guardar", pendientes: Math.max(0, e.pendientes - 1), error: ev.error };
    case "encolo":
      return { ...e, pendientes: e.pendientes + 1 };
    case "guardo":
      return { ...e, pendientes: Math.max(0, e.pendientes - 1), slides: e.slides + (ev.slides ?? 0), reels: e.reels + (ev.reels ?? 0), error: null };
    case "fallo":
      return { ...e, pendientes: Math.max(0, e.pendientes - 1), error: ev.error };
    case "cierra":
      return e.fase === "abierta" || e.fase === "abriendo" ? { ...e, fase: "cerrando" } : e;
    case "cerro":
      return e.fase === "cerrando" ? { ...e, fase: "cerrada" } : e;
    case "reinicio":
      return cronistaInicial();
  }
}

/** Lo que el estudio sabe de un reel recién cortado. */
export type ReelCortadoLocal = { id: string; titulo: string; tipo: string; duracionMs: number };

export type Cronista = {
  store: Pick<Store<EstadoCronista, EventoCronista>, "obtener" | "suscribir">;
  /** Sale en vivo: abre la charla. Devuelve su id. */
  empezar(inicio: { codigo: string; speakerId: string; titulo: string | null; paleta: Paleta | null }): string;
  /** El tablero cambió: guarda las slides nuevas, las que crecieron y las interactivas que quedaron listas. */
  tablero(lienzo: EstadoLienzo): void;
  /**
   * Se cortó un reel: sube el video (y su miniatura) y guarda la fila.
   * Devuelve la URL pública, o null si no se guardó (sin cuenta, sin charla o falló la subida):
   * en ese caso el estudio lo sube por el camino del vivo.
   */
  reel(reel: ReelCortadoLocal, video: Blob): Promise<string | null>;
  /** Termina la charla. Resuelve cuando todo lo pendiente quedó guardado (o falló). */
  terminar(cierre: { duracionS: number }): Promise<void>;
  /** ¿Hay una charla abierta que se está guardando? */
  activo(): boolean;
  /** Suelta la charla (la que quedó en vivo se cierra) y queda listo para otra. */
  reiniciar(): void;
};

export type DependenciasCronista = {
  repositorio: RepositorioDeCharlas;
  reloj: Reloj;
  azar: (cuantos: number) => ArrayLike<number>;
  /** Fragmento HTML de la slide base, ya «quieta» (sin el anillo de generando). */
  dibujarBase: (slide: Slide) => string;
  /** Saca un cuadro del video para la miniatura. Opcional: sin esto los reels van sin póster. */
  miniatura?: (video: Blob) => Promise<Blob | null>;
};

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function crearCronista(d: DependenciasCronista): Cronista {
  const store = crearStore(reducirCronista, cronistaInicial(), { ahora: d.reloj.ahora });
  const iso = () => new Date(d.reloj.ahora()).toISOString();

  /** Estado de UNA charla. Al reiniciar se cambia entero: lo que quedó en vuelo no pisa a la nueva. */
  let charla = nueva();
  function nueva() {
    return {
      id: null as string | null,
      inicio: 0,
      abierta: false,
      cerrada: false,
      cola: Promise.resolve(),
      /** id local de la slide → id guardado y huella de lo último que se mandó. */
      slides: new Map<string, { id: string; huella: string }>(),
      reels: 0,
    };
  }

  const vigente = (c: typeof charla) => c === charla;
  const despachar = (c: typeof charla, ev: EventoCronista) => vigente(c) && store.despachar(ev);

  /** Encola un guardado: corre después de los anteriores y solo si la charla llegó a abrirse. */
  function encolar<T>(c: typeof charla, tarea: () => Promise<T>, alGuardar: (r: T) => EventoCronista): Promise<T | null> {
    despachar(c, { tipo: "encolo" });
    const paso = c.cola.then(async () => {
      if (!c.abierta) {
        despachar(c, { tipo: "fallo", error: store.obtener().error ?? "La charla no se pudo guardar." });
        return null;
      }
      try {
        const r = await tarea();
        despachar(c, alGuardar(r));
        return r;
      } catch (e) {
        despachar(c, { tipo: "fallo", error: mensaje(e) });
        return null;
      }
    });
    c.cola = paso.then(() => undefined);
    return paso;
  }

  function cerrar(c: typeof charla, duracionS: number) {
    if (!c.id || c.cerrada) return c.cola;
    c.cerrada = true;
    const id = c.id;
    despachar(c, { tipo: "cierra" });
    void encolar(c, () => d.repositorio.cerrar(id, { terminoEn: iso(), duracionS }), () => ({ tipo: "guardo" }));
    c.cola = c.cola.then(() => void despachar(c, { tipo: "cerro" }));
    return c.cola;
  }

  return {
    store,

    empezar({ codigo, speakerId, titulo, paleta }) {
      charla = nueva();
      const c = charla;
      const id = nuevoId(d.azar);
      c.id = id;
      c.inicio = d.reloj.ahora();
      store.despachar({ tipo: "empezo", charlaId: id });
      c.cola = d.repositorio
        .crear({ id, codigo, speakerId, titulo, empezoEn: iso(), paleta })
        .then(() => {
          c.abierta = true;
          despachar(c, { tipo: "abrio" });
        })
        .catch((e) => void despachar(c, { tipo: "no-abrio", error: mensaje(e) }));
      return id;
    },

    tablero(lienzo) {
      const c = charla;
      // Después de terminar todavía puede llegar una interactiva que se estaba generando: se guarda igual.
      if (!c.id) return;
      const charlaId = c.id;
      const huellas: Record<string, string> = {};
      c.slides.forEach((v, k) => (huellas[k] = v.huella));
      const cambios = slidesPorGuardar(huellas, lienzo);
      if (!cambios.length) return;
      const filas: SlideGuardada[] = cambios.map(({ slide, orden }) => {
        const id = c.slides.get(slide.id)?.id ?? nuevoId(d.azar);
        // Se anota ya: si el tablero vuelve a cambiar antes de que termine este guardado, no se repite.
        c.slides.set(slide.id, { id, huella: huellaDeSlide(slide) });
        return {
          id,
          charlaId,
          orden,
          titulo: slide.titulo,
          idea: slide.idea,
          tipo: slide.tipo,
          tema: slide.tema,
          htmlBase: d.dibujarBase(slide),
          htmlRica: slide.rica.estado === "lista" ? slide.rica.html : null,
          tMs: Math.round(slide.creadaEnMs),
        };
      });
      const nuevas = filas.length;
      void encolar(c, () => d.repositorio.guardarSlides(filas), () => ({ tipo: "guardo", slides: nuevas })).then((ok) => {
        // Si falló, se olvida la huella: el próximo cambio del tablero las vuelve a mandar.
        if (ok === null) cambios.forEach(({ slide }) => c.slides.delete(slide.id));
      });
    },

    async reel(reel, video) {
      const c = charla;
      if (!c.id) return null;
      const charlaId = c.id;
      const id = nuevoId(d.azar);
      const orden = c.reels++;
      const fin = Math.max(0, d.reloj.ahora() - c.inicio);
      const fila = await encolar<ReelGuardado>(
        c,
        async () => {
          const videoUrl = await d.repositorio.subirClip(rutaDeClip(charlaId, id, reel.tipo), video, reel.tipo.split(";")[0]);
          // La miniatura es un extra: si no sale, el reel se guarda igual.
          let miniaturaUrl: string | null = null;
          try {
            const cuadro = (await d.miniatura?.(video)) ?? null;
            if (cuadro) miniaturaUrl = await d.repositorio.subirClip(rutaDeMiniatura(charlaId, id), cuadro, "image/jpeg");
          } catch {}
          const guardado: ReelGuardado = {
            id,
            charlaId,
            orden,
            titulo: reel.titulo,
            videoUrl,
            miniaturaUrl,
            formato: "camara",
            duracionS: Math.round(reel.duracionMs / 100) / 10,
            estado: "borrador",
            tInicioMs: Math.max(0, Math.round(fin - reel.duracionMs)),
            tFinMs: Math.round(fin),
            publicadoEn: null,
          };
          await d.repositorio.guardarReel(guardado);
          return guardado;
        },
        () => ({ tipo: "guardo", reels: 1 }),
      );
      return fila?.videoUrl ?? null;
    },

    terminar({ duracionS }) {
      return cerrar(charla, duracionS);
    },

    activo: () => Boolean(charla.id) && !charla.cerrada && store.obtener().fase !== "sin-guardar",

    reiniciar() {
      const c = charla;
      // Una charla que quedó en vivo (se fue de la página) se cierra sola: no queda colgada «en vivo».
      if (c.id && !c.cerrada) void cerrar(c, Math.round((d.reloj.ahora() - c.inicio) / 1000));
      charla = nueva();
      store.despachar({ tipo: "reinicio" });
    },
  };
}
