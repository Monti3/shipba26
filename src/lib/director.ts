import type { FotoVisual } from "@/core/dominio/visual";
import { camposDecidir, modoMotorDesde, rutaCalentar, type ModoMotor } from "@/core/dominio/motor";
import type { PoliticaLienzo } from "@/core/dominio/politica";
import type { Brief } from "./brief";
import { resumenParaIA, type EstadoLienzo, type Lectura } from "./lienzo";
import { metricas } from "./metricas";
import { conRitmo } from "./ritmo";
import type { Segmento } from "./segmento";
import { leerSimulado } from "./simulado";

export type Modo = "gpt" | "claude" | "simulado";

/** Ventana de charla que lee el director en cada llamada (LG-27: 30–60 s). */
export const VENTANA_S = 45;
/**
 * Cadencia de lectura. Con un director de ~1 s (Claude Haiku) conviene leer seguido:
 * a los 2,5 s si cerró una frase, a los 4 s sí o sí. La primera lectura de la charla
 * sale apenas hay una frase o unas pocas palabras. Solo hay una lectura en vuelo.
 */
const CADA_MIN_S = 2.5;
const CADA_MAX_S = 4;
const PALABRAS_PRIMERA = 8;
/** Una lectura que no vuelve en este tiempo se descarta: en vivo ya no sirve. */
const TIMEOUT_LECTURA_MS = 10000;
/** La caché del prompt dura 5 min: se refresca un poco antes mientras la charla sigue. */
const CALENTAR_CADA_MS = 4 * 60 * 1000;

export type MetricaLectura = {
  /** Ida y vuelta de la lectura, medida en el navegador. */
  ms: number;
  hastaMs: number;
  lectura: Lectura;
  /** Tiempo del modelo en el servidor, y quién respondió. */
  servidorMs?: number;
  modelo?: string;
  proveedor?: string;
};

let ultimoCalentado = 0;
/**
 * Modo del motor según la URL de esta pestaña. Se lee UNA vez al montar el estudio y desde ahí
 * viaja como dato (Director, /api/calentar, /api/decidir): ver src/core/dominio/motor.ts.
 */
export function modoDeLaPestana(): ModoMotor {
  return typeof window === "undefined" ? "v1" : modoMotorDesde(window.location.search);
}
/** Compatibilidad con las pruebas de Codex: verdadero en /vivo?escena=1. */
export function escenaActiva() {
  return modoDeLaPestana() === "escena";
}
/**
 * Precalienta la IA (caché del prompt del artista + esquema del director) sin bloquear nada.
 * Se puede llamar todas las veces que haga falta: solo pega al servidor cada ~4 min.
 */
export function calentarIA(modo: ModoMotor = "v1") {
  if (typeof window === "undefined") return;
  const ahora = Date.now();
  if (ahora - ultimoCalentado < CALENTAR_CADA_MS) return;
  ultimoCalentado = ahora;
  fetch(rutaCalentar(modo), { method: "POST" }).catch(() => {});
}

/** Lo que el laboratorio necesita saber de cada lectura para medir (sin transcripción). */
export type TrazaLectura = {
  seq: number;
  /** performance.now() del último final que entró antes de leer (0 si no se sabe). */
  recibido: number;
  enviado: number;
  respondido: number;
  servidorMs: number | null;
  proveedor: string | null;
  modelo: string | null;
  cacheLeidos: number | null;
};

type Dependencias = {
  modo: () => Modo;
  brief: () => Brief;
  lienzo: () => EstadoLienzo;
  escena?: () => FotoVisual | undefined;
  /** Modo de esta sesión (por defecto v1: el pedido a /api/decidir queda idéntico al de siempre). */
  motor?: () => ModoMotor;
  /** Política del resumen al director (por defecto la legada). */
  politica?: () => PoliticaLienzo;
  aplicar: (l: Lectura, ventana: string, tMs: number, nuevo: string, seq: number) => void;
  alMedir: (m: MetricaLectura) => void;
  alLog: (texto: string, tipo?: "info" | "error") => void;
  /** Laboratorio: cada lectura aplicada, con sus tiempos. */
  alTraza?: (t: TrazaLectura) => void;
  /** Laboratorio: una respuesta llegó tarde (otra generación) y se descartó, o falló. */
  alDescarte?: (motivo: "tarde" | "error") => void;
};

/**
 * Director del lado del navegador. Recibe segmentos finales (de la grabación
 * o del intérprete en vivo) y cada 2,5–4 s le manda al modelo la
 * ventana de los últimos ~45 s junto con el resumen de la pantalla.
 * Una sola lectura en vuelo a la vez.
 */
export class Director {
  private proximo = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private peticion?: AbortController;
  private vistos = new Set<string>();
  private recuperando = false;
  private recepcion = 0;
  private historial: Segmento[] = [];
  private leidos = 0;
  private ultimaLecturaMs = 0;
  private enVuelo = false;
  private otraPendiente = false;
  private finalizando = false;
  private generacion = 0;

  constructor(private deps: Dependencias) {}

  recibir(segmento: Segmento) {
    if (!segmento.final || !segmento.text.trim()) return;
    if (this.deps.modo() !== "simulado") calentarIA(this.deps.motor?.() ?? "v1");
    if (this.deps.escena?.()) {
      const k = JSON.stringify([segmento.sessionId, segmento.id, segmento.startMs]);
      if (this.vistos.has(k)) return;
      this.vistos.add(k);
      this.recepcion = performance.now();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.intentar(true), 650);
    }
    this.historial.push(segmento);
    this.intentar();
  }

  /**
   * Slide de apertura: con lo que el speaker contó en «¿De qué vas a hablar?», la primera slide sale
   * al tocar «Salir en vivo», antes de la primera palabra. Lo que diga después la hace crecer.
   */
  abrir(contexto: string) {
    const texto = contexto.replace(/\s+/g, " ").trim().slice(0, 600);
    if (!texto) return;
    if (this.deps.modo() !== "simulado") calentarIA(this.deps.motor?.() ?? "v1");
    this.historial.push({ id: "apertura", sessionId: "apertura", startMs: 0, endMs: 1, final: true, text: `De qué trata esta charla: ${texto.replace(/[.\s]+$/, "")}.` });
    this.intentar(true);
  }

  /** Hay una lectura en vuelo o esperando turno (el ensayo drena con espera limitada). */
  ocupado() {
    return this.enVuelo || this.otraPendiente;
  }

  /** La charla terminó: una última lectura con lo que falte. */
  terminar() {
    this.finalizando = true;
    this.intentar();
  }

  reiniciar() {
    clearTimeout(this.timer);
    this.proximo = 0;
    this.peticion?.abort();
    this.vistos.clear();
    this.recuperando = false;
    metricas.reiniciar();
    this.generacion++;
    this.historial = [];
    this.leidos = 0;
    this.ultimaLecturaMs = 0;
    this.enVuelo = false;
    this.otraPendiente = false;
    this.finalizando = false;
  }

  private intentar(forzar = false) {
    if (this.enVuelo) {
      this.otraPendiente = true;
      return;
    }
    const ultimo = this.historial[this.historial.length - 1];
    if (!ultimo || this.leidos >= this.historial.length) return;

    const desde = (ultimo.endMs - this.ultimaLecturaMs) / 1000;
    const cierra = /[.?!…]["»”]?$/.test(ultimo.text.trim());
    const primera =
      this.leidos === 0 &&
      (cierra || this.historial.reduce((n, s) => n + s.text.trim().split(/\s+/).length, 0) >= PALABRAS_PRIMERA);
    const toca = forzar || this.finalizando || primera || desde >= CADA_MAX_S || (desde >= CADA_MIN_S && cierra);
    if (!toca) return;
    if (this.deps.escena?.() && this.deps.modo() !== "simulado") {
      // La guardia por defecto permite 30 lecturas/minuto, también en ráfagas de finales.
      const ahora = performance.now();
      if (ahora < this.proximo) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.intentar(true), Math.ceil(this.proximo - ahora));
        return;
      }
      this.proximo = ahora + 2100;
    }
    void this.leer(ultimo.endMs);
  }

  private async leer(tMs: number) {
    const generacion = this.generacion;
    const ventanaSegs = this.historial.filter((s) => s.endMs >= tMs - VENTANA_S * 1000);
    const ventana = ventanaSegs.map((s) => s.text.trim()).join(" ");
    const nuevo = this.historial
      .slice(this.leidos)
      .map((s) => s.text.trim())
      .join(" ");
    const segundos = (tMs - (ventanaSegs[0]?.startMs ?? tMs)) / 1000;
    const esperaHablaMs = Math.max(0, tMs - (this.historial[this.leidos]?.startMs ?? tMs));
    this.enVuelo = true;
    const inicio = this.leidos,
      fin = this.historial.length,
      recibido = this.recepcion;
    clearTimeout(this.timer);
    this.leidos = fin;
    this.ultimaLecturaMs = tMs;
    const t0 = performance.now();

    try {
      const r =
        this.deps.modo() !== "simulado"
          ? await this.pedirLectura(ventana, nuevo, segundos, tMs)
          : { lectura: leerSimulado(this.deps.lienzo(), ventana) };
      if (generacion !== this.generacion) {
        this.deps.alDescarte?.("tarde");
        return;
      }
      this.recuperando = false;
      const { lectura } = r;
      const respondido = performance.now();
      const ms = Math.round(respondido - t0);
      // La slide que se pida al aplicar esta lectura queda atada a ella en las métricas.
      metricas.lectura(
        t0,
        {
          ms,
          servidorMs: r.ms ?? null,
          proveedor: r.proveedor ?? (this.deps.modo() !== "simulado" ? null : "simulado"),
          modelo: r.modelo ?? null,
          cacheLeidos: r.cache?.leidos ?? null,
          esperaHablaMs: Math.round(esperaHablaMs),
        },
        () => {
          this.deps.aplicar(this.deps.politica?.().ritmo ? conRitmo(this.deps.lienzo(), lectura, tMs) : lectura, ventana, tMs, nuevo, fin);
          const foto = this.deps.escena?.();
          if (foto)
            performance.mark("lg:lectura", {
              detail: { epoch: foto.epoch, rev: foto.rev, seq: fin, recibido, enviado: t0, proveedor: r.proveedor },
            });
          this.deps.alTraza?.({
            seq: fin,
            recibido,
            enviado: t0,
            respondido,
            servidorMs: r.ms ?? null,
            proveedor: r.proveedor ?? (this.deps.modo() === "simulado" ? "simulado" : null),
            modelo: r.modelo ?? null,
            cacheLeidos: r.cache?.leidos ?? null,
          });
        },
      );
      this.deps.alMedir({ ms, hastaMs: tMs, lectura, servidorMs: r.ms, modelo: r.modelo, proveedor: r.proveedor });
    } catch (e) {
      if (generacion !== this.generacion) {
        this.deps.alDescarte?.("tarde");
        return;
      }
      this.deps.alDescarte?.("error");
      if (this.deps.escena?.() && !this.recuperando && performance.now() - t0 < 5000) {
        this.leidos = inicio;
        this.recuperando = true;
        this.otraPendiente = true;
      } else this.recuperando = false;
      this.deps.alLog(`Director: ${(e as Error).message}`, "error");
    } finally {
      if (generacion === this.generacion) {
        this.enVuelo = false;
        if (this.otraPendiente || this.finalizando) {
          this.otraPendiente = false;
          this.intentar(Boolean(this.deps.escena?.()));
        }
      }
    }
  }

  private async pedirLectura(
    ventana: string,
    nuevo: string,
    segundos: number,
    tMs: number,
  ): Promise<{
    lectura: Lectura;
    ms?: number;
    modelo?: string;
    proveedor?: string;
    cache?: { leidos: number; escritos: number } | null;
  }> {
    this.peticion = new AbortController();
    const res = await fetch("/api/decidir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.any([this.peticion.signal, AbortSignal.timeout(TIMEOUT_LECTURA_MS)]),
      body: JSON.stringify({
        escena: this.deps.escena?.(),
        ...camposDecidir(this.deps.motor?.() ?? "v1"),
        brief: this.deps.brief(),
        lienzo: resumenParaIA(this.deps.lienzo(), tMs, this.deps.politica?.()),
        ventana,
        nuevo,
        segundos,
        proveedor: this.deps.modo(),
      }),
    });
    const datos = await res.json();
    if (!res.ok) throw new Error(datos.error ?? `HTTP ${res.status}`);
    return datos;
  }
}
