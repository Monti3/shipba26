import { crearStore, type Store } from "@/core/store";
import { crearVisualV2, type EstadoVisual, type EventoVisual } from "@/core/sesion/visual";
import { politicaDe } from "@/core/dominio/motor";
import { clasificarTransicion, cierraIdea, type Transicion } from "@/core/dominio/transicion";
import type { ContadoresEnsayo, DibujoEnsayo, MedicionLectura } from "@/core/dominio/diagnostico";
import { generarRica } from "../artista";
import type { Brief } from "../brief";
import { Director, type Modo, type TrazaLectura } from "../director";
import { actualizarRica, aplicarLectura, lienzoVacio, type EstadoLienzo, type Lectura } from "../lienzo";
import type { Segmento } from "../segmento";

/**
 * Un canal = UNA corrida del motor: tablero, mundo visual, director y slide rica, con su medición.
 * El ensayo crea uno por sesión (V2). La comparación A/B crea uno V1 y después uno V2, nunca a la vez.
 *
 * - «v1»: política y esquema originales. Sin foto del mundo: el pedido a /api/decidir es el de siempre.
 * - «v2»: escena de Codex + aportes de Mateo + transición editorial explícita.
 *
 * Nada de esto transmite, graba ni sube: no hay emisor, sala ni grabador en el ensayo.
 */
export type ModoCanal = "v1" | "v2";

const MAX_INTENTOS = 2;
const ESPERA_PRUEBA_MS = 15000;

export type EstadoCanal = {
  modo: ModoCanal;
  corrida: string;
  lienzo: EstadoLienzo;
  parciales: Record<string, string>;
  director: "quieto" | "leyendo" | "error";
  ultimoError: string | null;
  ultimaTransicion: Transicion | null;
  contadores: ContadoresEnsayo;
};

type EventoCanal = { tipo: "fijar"; cambio: Partial<EstadoCanal> };

export type OpcionesCanal = {
  modo: ModoCanal;
  corrida: string;
  sesion: string;
  proveedor: () => Modo;
  brief: () => Brief;
  contadores: ContadoresEnsayo;
  alMedicion: (m: MedicionLectura) => void;
  alLog: (texto: string, tipo?: "info" | "error") => void;
};

export class Canal {
  readonly store: Store<EstadoCanal, EventoCanal>;
  readonly visual: Store<EstadoVisual, EventoVisual>;
  private director: Director;
  private abortos = new Map<string, AbortController>();
  private esperas = new Map<string, ReturnType<typeof setTimeout>>();
  private pendientes = new Map<string, MedicionLectura & { espera: { tipo: "frame"; rev: number; epoch: number } | { tipo: "slide"; token: string } }>();
  private observador: PerformanceObserver | null = null;
  private vivo = true;
  private epochEnsayo = 0;
  /** fin del audio (performance.now) por seq del final, si la fuente lo conoce (replay). */
  private finAudio = new Map<number, number>();
  /** Cuándo entró cada final (performance.now), por seq: igual para V1 y V2. */
  private recepcion = new Map<number, number>();
  private seqFinal = 0;

  constructor(private o: OpcionesCanal) {
    const politica = politicaDe(o.modo);
    this.store = crearStore<EstadoCanal, EventoCanal>((e, ev) => ({ ...e, ...ev.cambio }), {
      modo: o.modo,
      corrida: o.corrida,
      lienzo: lienzoVacio(),
      parciales: {},
      director: "quieto",
      ultimoError: null,
      ultimaTransicion: null,
      contadores: o.contadores,
    });
    this.visual = crearVisualV2();
    const v2 = o.modo === "v2";
    this.director = new Director({
      modo: o.proveedor,
      brief: o.brief,
      lienzo: () => this.estado.lienzo,
      // V1 del A/B: sin foto del mundo, igual que el estudio de siempre.
      escena: () => (v2 ? this.visual.obtener().foto : undefined),
      motor: () => (v2 ? "v2" : "v1"),
      politica: () => politica,
      aplicar: (l, ventana, tMs, nuevo, seq) => this.aplicar(l, ventana, tMs, nuevo, seq),
      alMedir: () => this.fijar({ director: "quieto", ultimoError: null }),
      alLog: (texto, tipo) => {
        o.alLog(texto, tipo);
        if (tipo === "error" && texto.startsWith("Director: ")) this.fijar({ director: "error", ultimoError: texto.slice(10) });
      },
      alTraza: (t) => this.trazar(t),
      alDescarte: (motivo) => this.contar(motivo === "tarde" ? "descartes" : "errores"),
    });
    if (typeof window !== "undefined") {
      window.addEventListener("message", this.alMensaje);
      if (typeof PerformanceObserver !== "undefined") {
        this.observador = new PerformanceObserver((lista) => {
          for (const m of lista.getEntries()) if (m.name === "lg:frame") this.alFrame(m as PerformanceMark);
        });
        try {
          this.observador.observe({ type: "mark" });
        } catch {
          this.observador = null;
        }
      }
    }
  }

  get estado() {
    return this.store.obtener();
  }

  get activo() {
    return this.vivo;
  }

  private fijar(cambio: Partial<EstadoCanal>) {
    if (this.vivo) this.store.despachar({ tipo: "fijar", cambio });
  }

  private contar(k: keyof ContadoresEnsayo, n = 1) {
    this.o.contadores[k] += n;
    this.fijar({ contadores: { ...this.o.contadores } });
  }

  /** Un final confirmado entra al director (los parciales nunca autorizan cambios). */
  recibir(final: Segmento, epoch: number, finAudioMs: number | null = null) {
    if (!this.vivo) return;
    this.epochEnsayo = epoch;
    this.seqFinal++;
    this.recepcion.set(this.seqFinal, performance.now());
    if (finAudioMs !== null) this.finAudio.set(this.seqFinal, finAudioMs);
    this.director.recibir(final);
  }

  /** El director todavía tiene una lectura en vuelo o pendiente. */
  ocupado() {
    return this.director.ocupado();
  }

  /** La fuente terminó: una última lectura con lo que falte. */
  terminar() {
    this.director.terminar();
  }

  /** Nueva época: tablero, mundo y director a cero. Las respuestas en vuelo se descartan. */
  reiniciar() {
    this.director.reiniciar();
    this.visual.despachar({ tipo: "inicio" });
    this.abortos.forEach((a) => a.abort());
    this.abortos.clear();
    this.esperas.forEach((t) => clearTimeout(t));
    this.esperas.clear();
    this.pendientes.clear();
    this.finAudio.clear();
    this.recepcion.clear();
    this.seqFinal = 0;
    this.fijar({ lienzo: lienzoVacio(), parciales: {}, director: "quieto", ultimoError: null, ultimaTransicion: null });
  }

  destruir() {
    if (!this.vivo) return;
    this.reiniciar();
    this.vivo = false;
    if (typeof window !== "undefined") window.removeEventListener("message", this.alMensaje);
    this.observador?.disconnect();
  }

  /* ---------------- lectura → tablero + mundo ---------------- */

  private aplicar(l: Lectura, ventana: string, tMs: number, nuevo: string, seq: number) {
    if (!this.vivo) return;
    const politica = politicaDe(this.o.modo);
    const previoLienzo = this.estado.lienzo;
    const previa = previoLienzo.actual ? previoLienzo.slides[previoLienzo.actual] : null;
    const r = aplicarLectura(previoLienzo, l, tMs, ventana, politica);
    // V1 no conoce la transición editorial: toda «nueva» es una idea nueva (y en el vivo corta el reel).
    const transicion: Transicion =
      this.o.modo === "v1"
        ? r.efecto === "nueva"
          ? "idea"
          : "continua"
        : clasificarTransicion({ efecto: r.efecto, previa, lectura: l, tMs, politica });
    if (r.efecto === "nueva" && previa) {
      if (transicion === "pagina") this.contar("paginas");
      // En el vivo, V1 corta el reel en toda «nueva». V2 solo cierra la idea en idea/tema; nunca por paginar.
      const cierra = this.o.modo === "v1" ? true : cierraIdea(transicion);
      if (cierra) {
        this.contar("cierres");
        this.contar("cortes");
      }
      // Una idea que se cerró ya no necesita su slide rica: nada tardío tapa lo que viene.
      for (const [id, a] of this.abortos) if (id !== r.estado.actual) a.abort();
    }
    const fotoAntes = this.visual.obtener().foto;
    if (this.o.modo === "v2") {
      this.visual.despachar({
        tipo: "lectura",
        orden: l.visual,
        nuevo,
        nueva: r.efecto === "nueva",
        seq,
        epoch: fotoAntes.epoch,
        transicion,
      });
    }
    const foto = this.visual.obtener().foto;
    this.fijar({ lienzo: r.estado, ultimaTransicion: transicion });
    const actual = r.estado.actual ? r.estado.slides[r.estado.actual] : null;
    this.o.alLog(
      `· ${l.accion}${transicion !== "continua" ? ` (${transicion})` : ""} · ${l.tipo} · visual ${foto.plano ?? "—"} · ${l.confianza.toFixed(2)}`,
    );
    // El artista solo cuando ninguna receta local cubre la intención (sin mundo activo).
    if (r.pedirRica && !foto.plano) void this.lanzarRica(r.pedirRica);
    else if (foto.plano) this.abortos.forEach((a) => a.abort());

    // Qué cambio visible esperar para medir esta lectura.
    const base: MedicionLectura = {
      sesion: this.o.sesion,
      corrida: this.o.corrida,
      epoch: foto.epoch,
      seq,
      rev: foto.plano ? foto.rev : (actual?.versionBase ?? 0),
      finAudio: this.finAudio.get(seq) ?? null,
      recibido: 0,
      enviado: 0,
      respondido: 0,
      servidorMs: null,
      primerCambio: null,
      estable: null,
      dibujo: null,
      sinCambio: true,
      generica: false,
      cacheLeidos: null,
    };
    this.ultimaBase = base;
    if (foto.plano && foto.rev !== fotoAntes.rev) {
      this.ultimaEspera = { tipo: "frame", rev: foto.rev, epoch: foto.epoch };
    } else if (!foto.plano && actual && (r.efecto !== "nada" || fotoAntes.plano)) {
      this.ultimaEspera = { tipo: "slide", token: `${actual.id}:base:${actual.versionBase}` };
    } else this.ultimaEspera = null;
  }

  private ultimaBase: MedicionLectura | null = null;
  private ultimaEspera: { tipo: "frame"; rev: number; epoch: number } | { tipo: "slide"; token: string } | null = null;

  /** El director avisa los tiempos de la lectura que acaba de aplicar. */
  private trazar(t: TrazaLectura) {
    this.contar("director");
    const base = this.ultimaBase;
    if (!base) return;
    const m: MedicionLectura = {
      ...base,
      seq: t.seq,
      finAudio: this.finAudio.get(t.seq) ?? base.finAudio,
      recibido: this.recepcion.get(t.seq) ?? (t.recibido || t.enviado),
      enviado: t.enviado,
      respondido: t.respondido,
      servidorMs: t.servidorMs,
      cacheLeidos: t.cacheLeidos,
    };
    const espera = this.ultimaEspera;
    this.ultimaBase = null;
    this.ultimaEspera = null;
    if (!espera) {
      this.o.alMedicion(m);
      return;
    }
    const clave = espera.tipo === "frame" ? `f:${espera.epoch}:${espera.rev}` : `s:${espera.token}`;
    this.pendientes.set(clave, { ...m, espera });
    // Si nunca se ve (superficie oculta, pestaña en segundo plano), queda sin cambio útil.
    setTimeout(() => {
      const p = this.pendientes.get(clave);
      if (!p) return;
      this.pendientes.delete(clave);
      const { espera: _e, ...resto } = p;
      void _e;
      this.o.alMedicion(resto);
    }, 20000);
  }

  private resolver(clave: string, t: number, dibujo: DibujoEnsayo) {
    const p = this.pendientes.get(clave);
    if (!p) return;
    this.pendientes.delete(clave);
    // No cuenta un cambio en una superficie oculta.
    if (typeof document !== "undefined" && document.hidden) return;
    const { espera: _e, ...resto } = p;
    void _e;
    const foto = this.visual.obtener().foto;
    this.o.alMedicion({
      ...resto,
      primerCambio: t,
      estable: t,
      dibujo,
      sinCambio: false,
      generica: dibujo === "slide" && !foto.plano,
    });
  }

  private alFrame(m: PerformanceMark) {
    const d = m.detail as { rev?: number; epoch?: number; motor?: string; plano?: string } | null;
    if (!d || typeof d.rev !== "number") return;
    const dibujo: DibujoEnsayo = d.motor === "SVG" ? "svg" : d.motor === "2D" ? "2D" : "3D";
    this.resolver(`f:${d.epoch}:${d.rev}`, m.startTime, dibujo);
  }

  /* ---------------- slide rica (mismo ciclo que el estudio) ---------------- */

  private alMensaje = (e: MessageEvent) => {
    const d = e.data as { lg?: boolean; token?: string; tipo?: string; detalle?: string };
    if (!d?.lg || typeof d.token !== "string") return;
    const [id, clase, v] = d.token.split(":");
    if (clase === "base" && d.tipo === "listo") {
      this.resolver(`s:${d.token}`, performance.now(), "slide");
      return;
    }
    if (clase !== "rica") return;
    const s = this.estado.lienzo.slides[id];
    if (!s || s.rica.version !== Number(v)) return;
    if (d.tipo === "listo" && s.rica.estado === "probando") {
      clearTimeout(this.esperas.get(id));
      this.fijar({ lienzo: actualizarRica(this.estado.lienzo, id, { estado: "lista" }) });
    } else if (d.tipo === "error" && (s.rica.estado === "probando" || s.rica.estado === "lista")) {
      this.fallarRica(id, s.rica.version, d.detalle ?? "error");
    }
  };

  private pintarParcial(id: string, texto: string | null) {
    const parciales = { ...this.estado.parciales };
    if (texto === null) delete parciales[id];
    else parciales[id] = texto;
    this.fijar({ parciales });
  }

  private async lanzarRica(id: string, reintento: { error: string; codigo: string | null } | null = null) {
    const slide = this.estado.lienzo.slides[id];
    if (!slide || !this.vivo) return;
    this.abortos.get(id)?.abort();
    const control = new AbortController();
    this.abortos.set(id, control);
    const version = slide.rica.version + 1;
    this.fijar({
      lienzo: actualizarRica(this.estado.lienzo, id, { estado: "generando", version, intentos: slide.rica.intentos + 1, error: undefined }),
    });
    if (this.o.proveedor() !== "simulado") this.contar("artista");
    try {
      const { html, ms } = await generarRica(
        this.estado.lienzo.slides[id],
        this.o.brief(),
        this.o.proveedor(),
        reintento,
        (t) => this.pintarParcial(id, t),
        control.signal,
      );
      // Llegó tarde (otra versión, otra idea, o ya hay un mundo en pantalla): no tapa nada.
      if (control.signal.aborted || this.estado.lienzo.slides[id]?.rica.version !== version) return;
      this.fijar({ lienzo: actualizarRica(this.estado.lienzo, id, { estado: "probando", html, ms }) });
      clearTimeout(this.esperas.get(id));
      this.esperas.set(
        id,
        setTimeout(() => {
          const s = this.estado.lienzo.slides[id];
          if (s?.rica.version === version && s.rica.estado === "probando") this.fallarRica(id, version, "la slide no terminó de cargar");
        }, ESPERA_PRUEBA_MS),
      );
    } catch (e) {
      if (control.signal.aborted) return;
      this.fallarRica(id, version, (e as Error).message);
    } finally {
      this.pintarParcial(id, null);
      if (this.abortos.get(id) === control) this.abortos.delete(id);
    }
  }

  private fallarRica(id: string, version: number, error: string) {
    const s = this.estado.lienzo.slides[id];
    if (!s || s.rica.version !== version) return;
    clearTimeout(this.esperas.get(id));
    if (s.rica.intentos < MAX_INTENTOS) void this.lanzarRica(id, { error, codigo: s.rica.html });
    else this.fijar({ lienzo: actualizarRica(this.estado.lienzo, id, { estado: "fallo", error }) });
  }
}
