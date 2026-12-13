import { armarVentana, tocaLeer } from "../dominio/cadencia";
import { VENTANAS_SEGUIDAS } from "../dominio/lectura";
import { actualizarRica, aplicarLectura } from "../dominio/lienzo";
import { registrar, type Medicion } from "../dominio/metricas";
import { esUtil } from "../dominio/segmento";
import { ESPERA_PRUEBA_MS, MAX_INTENTOS_RICA, slideActual } from "../dominio/slide";
import { directorInicial, estadoInicial, MAX_REGISTRO, type EstadoSesion } from "./estado";
import type { EfectoSesion, EventoSesion } from "./eventos";

type Salida = readonly [EstadoSesion, readonly EfectoSesion[]];
const SIN_EFECTOS: readonly EfectoSesion[] = [];

function anotar(e: EstadoSesion, ahora: number, texto: string, tipo: "info" | "error" = "info"): EstadoSesion {
  const n = (e.registro[e.registro.length - 1]?.n ?? 0) + 1;
  return { ...e, registro: [...e.registro.slice(-(MAX_REGISTRO - 1)), { n, t: ahora, texto, tipo }] };
}

const medir = (e: EstadoSesion, m: Medicion): EstadoSesion => ({ ...e, mediciones: registrar(e.mediciones, m) });

/** Vuelve a cero la charla, conservando lo que el speaker configuró. */
function limpiar(e: EstadoSesion): EstadoSesion {
  return {
    ...estadoInicial({ brief: e.brief, modo: e.modo }),
    director: directorInicial(e.director.generacion + 1),
    publico: e.publico,
    registro: e.registro,
  };
}

/** Director: si toca y no hay una lectura en vuelo, pide una. */
function evaluarDirector(e: EstadoSesion): Salida {
  const d = e.director;
  if (d.enVuelo) return [d.otraPendiente ? e : { ...e, director: { ...d, otraPendiente: true } }, SIN_EFECTOS];
  const ultimo = e.segmentos[e.segmentos.length - 1];
  if (!ultimo || d.leidos >= e.segmentos.length) return [e, SIN_EFECTOS];
  if (!tocaLeer(ultimo, d.ultimaLecturaMs, d.finalizando)) return [e, SIN_EFECTOS];
  const v = armarVentana(e.segmentos, d.leidos);
  if (!v) return [e, SIN_EFECTOS];
  return [
    { ...e, director: { ...d, enVuelo: true, otraPendiente: false, leidos: e.segmentos.length, ultimaLecturaMs: v.tMs } },
    [{ tipo: "leer", generacion: d.generacion, ...v }],
  ];
}

/** La lectura en vuelo terminó (bien o mal): si quedó charla sin leer, se intenta otra. */
function soltarDirector(e: EstadoSesion): Salida {
  const d = e.director;
  const seguir = d.otraPendiente || d.finalizando;
  const libre = { ...e, director: { ...d, enVuelo: false, otraPendiente: false } };
  return seguir ? evaluarDirector(libre) : [libre, SIN_EFECTOS];
}

/** Arranca (o reintenta) la generación de la slide rica. */
function lanzarRica(e: EstadoSesion, ahora: number, id: string, reintento: { error: string; codigo: string | null } | null): Salida {
  const s = e.lienzo.slides[id];
  if (!s) return [e, SIN_EFECTOS];
  const version = s.rica.version + 1;
  const lienzo = actualizarRica(e.lienzo, id, { estado: "generando", version, intentos: s.rica.intentos + 1, error: undefined });
  const texto = `«${s.titulo}»: ${reintento ? "reintento de" : "generando"} slide interactiva`;
  return [anotar({ ...e, lienzo }, ahora, texto), [{ tipo: "generar-rica", id, version, reintento }]];
}

function sinParcial(e: EstadoSesion, id: string): EstadoSesion {
  if (!(id in e.parciales)) return e;
  const parciales = { ...e.parciales };
  delete parciales[id];
  return { ...e, parciales };
}

/**
 * Reductor de la sesión en vivo. Función pura: (estado, evento, ahora) → [estado, efectos].
 * Acá viven TODAS las reglas de coordinación: cadencia del director, máquina de la slide rica
 * (generar → probar → lista, con reintento), corte y subida de reels.
 * `ahora` es el reloj de pared en ms (lo pone el store).
 */
export function reducirSesion(e: EstadoSesion, ev: EventoSesion, ahora: number): Salida {
  switch (ev.tipo) {
    /* ---------------- ciclo de vida ---------------- */
    case "sesion/iniciada": {
      const limpio = limpiar(e);
      const sesion = { id: ev.id, codigo: ev.codigo, fase: "en-vivo" as const, inicio: ahora, fin: null };
      const texto = ev.codigo ? `En vivo · sala ${ev.codigo}` : "En vivo";
      return [anotar({ ...limpio, sesion }, ahora, texto), [{ tipo: "cancelar-ricas" }]];
    }
    case "sesion/terminada": {
      if (e.sesion.fase !== "en-vivo") return [e, SIN_EFECTOS];
      const fin: EstadoSesion = {
        ...e,
        sesion: { ...e.sesion, fase: "terminada", fin: ahora },
        voz: { ...e.voz, parcial: "" },
        director: { ...e.director, finalizando: true },
      };
      return evaluarDirector(anotar(fin, ahora, "Fin de la transmisión"));
    }
    case "sesion/reiniciada":
      return [limpiar(e), [{ tipo: "cancelar-ricas" }]];
    case "brief/cambiado":
      return [{ ...e, brief: ev.brief }, SIN_EFECTOS];
    case "modo/cambiado":
      return [{ ...e, modo: ev.modo }, SIN_EFECTOS];

    /* ---------------- voz ---------------- */
    case "voz/parcial":
      return [e.voz.parcial === ev.texto ? e : { ...e, voz: { ...e.voz, parcial: ev.texto } }, SIN_EFECTOS];
    case "voz/final": {
      if (!esUtil(ev.segmento)) return [e, SIN_EFECTOS];
      const con: EstadoSesion = {
        ...e,
        segmentos: [...e.segmentos, ev.segmento],
        voz: { parcial: "", final: ev.segmento.text, error: null },
      };
      return evaluarDirector(con);
    }
    case "voz/error":
      return [anotar({ ...e, voz: { ...e.voz, error: ev.mensaje } }, ahora, ev.mensaje, "error"), SIN_EFECTOS];
    case "voz/fin":
      return evaluarDirector({ ...e, director: { ...e.director, finalizando: true } });

    /* ---------------- director ---------------- */
    case "motor/lectura": {
      if (ev.generacion !== e.director.generacion) return [e, SIN_EFECTOS];
      const l = ev.lectura;
      const r = aplicarLectura(e.lienzo, l, ev.tMs, ev.ventana);
      const s = slideActual(r.estado);
      let sig: EstadoSesion = {
        ...e,
        lienzo: r.estado,
        director: { ...e.director, ultima: { ms: ev.ms, hastaMs: ev.tMs, lectura: l } },
      };
      sig = medir(sig, { etapa: "director", ms: ev.ms, en: ahora });
      if (r.efecto === "nueva" && e.sesion.fase === "en-vivo" && e.sesion.inicio !== null) {
        // Desde que terminó la frase hasta que la slide base está en pantalla.
        sig = medir(sig, { etapa: "voz-a-slide", ms: Math.max(0, ahora - e.sesion.inicio - ev.tMs), en: ahora, ref: s?.id });
      }
      sig = anotar(
        sig,
        ahora,
        `· ${l.accion} · ${l.tipo} · rico ${l.visual_rico ? "sí" : "no"} · ${l.confianza.toFixed(2)} · racha ${s?.racha ?? 0}/${VENTANAS_SEGUIDAS}`,
      );
      if (r.efecto === "nueva" && s) sig = anotar(sig, ahora, `Nueva slide: «${s.titulo}» (${l.tipo})`);
      if (r.efecto === "ampliada" && s) sig = anotar(sig, ahora, `Crece «${s.titulo}»`);

      const efectos: EfectoSesion[] = [];
      // Al cerrarse una idea se corta el reel de la idea anterior.
      if (r.cerrada && e.sesion.fase === "en-vivo") efectos.push({ tipo: "cortar-reel", titulo: r.cerrada.titulo });
      if (r.pedirRica) {
        const [conRica, ef] = lanzarRica(sig, ahora, r.pedirRica, null);
        sig = conRica;
        efectos.push(...ef);
      }
      const [final, ef] = soltarDirector(sig);
      return [final, [...efectos, ...ef]];
    }
    case "motor/lectura-fallo": {
      if (ev.generacion !== e.director.generacion) return [e, SIN_EFECTOS];
      return soltarDirector(anotar(e, ahora, `Director: ${ev.error}`, "error"));
    }

    /* ---------------- slide rica ---------------- */
    case "rica/parcial": {
      const s = e.lienzo.slides[ev.id];
      if (!s || s.rica.version !== ev.version || s.rica.estado !== "generando") return [e, SIN_EFECTOS];
      return [{ ...e, parciales: { ...e.parciales, [ev.id]: ev.texto } }, SIN_EFECTOS];
    }
    case "rica/generada": {
      const s = e.lienzo.slides[ev.id];
      if (!s || s.rica.version !== ev.version || s.rica.estado !== "generando") return [e, SIN_EFECTOS];
      let sig = sinParcial({ ...e, lienzo: actualizarRica(e.lienzo, ev.id, { estado: "probando", html: ev.html, ms: ev.ms }) }, ev.id);
      sig = medir(sig, { etapa: "artista", ms: ev.ms, en: ahora, ref: ev.id });
      return [sig, [{ tipo: "vigilar-prueba", id: ev.id, version: ev.version, ms: ESPERA_PRUEBA_MS }]];
    }
    case "rica/lista": {
      const s = e.lienzo.slides[ev.id];
      if (!s || s.rica.version !== ev.version || s.rica.estado !== "probando") return [e, SIN_EFECTOS];
      const sig = { ...e, lienzo: actualizarRica(e.lienzo, ev.id, { estado: "lista" }) };
      return [anotar(sig, ahora, `«${s.titulo}»: slide interactiva lista (${((s.rica.ms ?? 0) / 1000).toFixed(1)} s)`), SIN_EFECTOS];
    }
    case "rica/fallo": {
      const s = e.lienzo.slides[ev.id];
      if (!s || s.rica.version !== ev.version) return [e, SIN_EFECTOS];
      const valido =
        ev.origen === "generacion"
          ? s.rica.estado === "generando"
          : ev.origen === "vencimiento"
            ? s.rica.estado === "probando"
            : s.rica.estado === "probando" || s.rica.estado === "lista";
      if (!valido) return [e, SIN_EFECTOS];
      const limpio = sinParcial(e, ev.id);
      if (s.rica.intentos < MAX_INTENTOS_RICA) {
        const avisado = anotar(limpio, ahora, `«${s.titulo}»: la slide interactiva falló (${ev.error}); reintento con el error`, "error");
        return lanzarRica(avisado, ahora, ev.id, { error: ev.error, codigo: s.rica.html });
      }
      const sig = { ...limpio, lienzo: actualizarRica(limpio.lienzo, ev.id, { estado: "fallo", error: ev.error }) };
      return [anotar(sig, ahora, `«${s.titulo}»: falló ${MAX_INTENTOS_RICA} veces; queda la slide base`, "error"), SIN_EFECTOS];
    }

    /* ---------------- reels ---------------- */
    case "reel/cortado": {
      if (e.reels.some((r) => r.id === ev.reel.id)) return [e, SIN_EFECTOS];
      const sube = e.sesion.codigo !== null;
      const reel = { ...ev.reel, urlPublica: null, estado: sube ? ("subiendo" as const) : ("local" as const) };
      const sig = anotar({ ...e, reels: [reel, ...e.reels] }, ahora, `Reel cortado: «${reel.titulo}» (${Math.round(reel.duracionMs / 1000)} s)`);
      return [sig, sube ? [{ tipo: "subir-reel", id: reel.id }] : SIN_EFECTOS];
    }
    case "reel/subido": {
      if (!e.reels.some((r) => r.id === ev.id)) return [e, SIN_EFECTOS];
      const reels = e.reels.map((r) => (r.id === ev.id ? { ...r, urlPublica: ev.url, estado: "publicado" as const } : r));
      return [medir({ ...e, reels }, { etapa: "subida-reel", ms: ev.ms, en: ahora, ref: ev.id }), SIN_EFECTOS];
    }
    case "reel/subida-fallo": {
      const reel = e.reels.find((r) => r.id === ev.id);
      if (!reel) return [e, SIN_EFECTOS];
      const reels = e.reels.map((r) => (r.id === ev.id ? { ...r, estado: "sin-subir" as const } : r));
      return [anotar({ ...e, reels }, ahora, `El reel «${reel.titulo}» no se pudo subir para el público (${ev.error})`, "error"), SIN_EFECTOS];
    }

    /* ---------------- público y registro ---------------- */
    case "publico/conexion":
      return [e.publico.conexion === ev.conexion ? e : { ...e, publico: { conexion: ev.conexion } }, SIN_EFECTOS];
    case "registro/nota":
      return [anotar(e, ahora, ev.texto, ev.nivel), SIN_EFECTOS];
  }
}
