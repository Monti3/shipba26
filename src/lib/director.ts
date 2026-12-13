import type { Brief } from "./brief";
import { resumenParaIA, type EstadoLienzo, type Lectura } from "./lienzo";
import type { Segmento } from "./segmento";
import { leerSimulado } from "./simulado";

export type Modo = "gpt" | "claude" | "simulado";

/** Ventana de charla que lee el director en cada llamada (LG-27: 30–60 s). */
export const VENTANA_S = 45;
/** Se llama cada 5–8 s: a los 5 s si cerró una frase, a los 8 s sí o sí. */
const CADA_MIN_S = 5;
const CADA_MAX_S = 8;

export type MetricaLectura = { ms: number; hastaMs: number; lectura: Lectura };

type Dependencias = {
  modo: () => Modo;
  brief: () => Brief;
  lienzo: () => EstadoLienzo;
  aplicar: (l: Lectura, ventana: string, tMs: number) => void;
  alMedir: (m: MetricaLectura) => void;
  alLog: (texto: string, tipo?: "info" | "error") => void;
};

/**
 * Director del lado del navegador. Recibe segmentos finales (de la grabación
 * o, más adelante, del intérprete en vivo) y cada 5–8 s le manda al modelo la
 * ventana de los últimos ~45 s junto con el resumen de la pantalla.
 * Una sola lectura en vuelo a la vez.
 */
export class Director {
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
    this.historial.push(segmento);
    this.intentar();
  }

  /** La charla terminó: una última lectura con lo que falte. */
  terminar() {
    this.finalizando = true;
    this.intentar();
  }

  reiniciar() {
    this.generacion++;
    this.historial = [];
    this.leidos = 0;
    this.ultimaLecturaMs = 0;
    this.enVuelo = false;
    this.otraPendiente = false;
    this.finalizando = false;
  }

  private intentar() {
    if (this.enVuelo) {
      this.otraPendiente = true;
      return;
    }
    const ultimo = this.historial[this.historial.length - 1];
    if (!ultimo || this.leidos >= this.historial.length) return;

    const desde = (ultimo.endMs - this.ultimaLecturaMs) / 1000;
    const cierra = /[.?!…]["»”]?$/.test(ultimo.text.trim());
    const toca =
      this.finalizando || desde >= CADA_MAX_S || (desde >= CADA_MIN_S && cierra);
    if (!toca) return;
    void this.leer(ultimo.endMs);
  }

  private async leer(tMs: number) {
    const generacion = this.generacion;
    const ventanaSegs = this.historial.filter((s) => s.endMs >= tMs - VENTANA_S * 1000);
    const ventana = ventanaSegs.map((s) => s.text.trim()).join(" ");
    const nuevo = this.historial.slice(this.leidos).map((s) => s.text.trim()).join(" ");
    const segundos = (tMs - (ventanaSegs[0]?.startMs ?? tMs)) / 1000;
    this.enVuelo = true;
    this.leidos = this.historial.length;
    this.ultimaLecturaMs = tMs;
    const t0 = performance.now();

    try {
      const lectura =
        this.deps.modo() !== "simulado"
          ? await this.pedirLectura(ventana, nuevo, segundos, tMs)
          : leerSimulado(this.deps.lienzo(), ventana);
      if (generacion !== this.generacion) return;
      this.deps.aplicar(lectura, ventana, tMs);
      this.deps.alMedir({ ms: Math.round(performance.now() - t0), hastaMs: tMs, lectura });
    } catch (e) {
      if (generacion !== this.generacion) return;
      this.deps.alLog(`Director: ${(e as Error).message}`, "error");
    } finally {
      if (generacion === this.generacion) {
        this.enVuelo = false;
        if (this.otraPendiente || this.finalizando) {
          this.otraPendiente = false;
          this.intentar();
        }
      }
    }
  }

  private async pedirLectura(ventana: string, nuevo: string, segundos: number, tMs: number): Promise<Lectura> {
    const res = await fetch("/api/decidir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: this.deps.brief(),
        lienzo: resumenParaIA(this.deps.lienzo(), tMs),
        ventana,
        nuevo,
        segundos,
        proveedor: this.deps.modo(),
      }),
    });
    const datos = await res.json();
    if (!res.ok) throw new Error(datos.error ?? `HTTP ${res.status}`);
    return datos.lectura as Lectura;
  }
}
