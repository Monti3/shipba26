"use client";

import { createClient, RealtimeClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { ensobrar, EVENTO_ESTUDIO, EVENTO_PUBLICO, leerMensajePublico, type CuerpoEstudio } from "@/core/dominio/enlace";
import { atenderPedido, emisionInicial, emitirEstado, emitirReel, emitirSub, emitirTablero, emitirVisual, foto, latido, type EstadoEmision, type SlideFuente } from "@/core/publico/emision";
import type { FotoVisual } from "@/core/dominio/visual";
import type { Brief } from "./brief";
import type { EstadoLienzo, Slide } from "./lienzo";

/**
 * Público en vivo: el estudio emite por Supabase Realtime (broadcast, sin tablas)
 * y los celulares que entran por QR escuchan el mismo canal `charla:<codigo>`.
 * Sin las claves de Supabase todo esto queda apagado y el estudio sigue andando.
 */

// Proyecto «liveguide» (São Paulo). La clave anónima es pública por diseño (va al navegador);
// las variables de entorno, si están cargadas, tienen prioridad.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kvvpcgvcoheneqvcgtmf.supabase.co";
const CLAVE =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2dnBjZ3Zjb2hlbmVxdmNndG1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNzUzMjUsImV4cCI6MjExMjc1MTMyNX0.AOD-1QUaoh0SSXkdoFgceWTpIANh-kE2QPK9sy9jMP0";
export const BUCKET_CLIPS = "clips";

export const publicoDisponible = Boolean(URL && CLAVE);

let cliente: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  if (!publicoDisponible) return null;
  // La sesión de la cuenta (src/lib/db/cuenta.ts) vive en este mismo cliente, guardada en localStorage.
  cliente ??= createClient(URL!, CLAVE!, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Solo el regreso del mail de registro inicia sesión desde la URL.
      detectSessionInUrl: (url, params) => url.pathname === "/entrar" && params.type === "signup" && Boolean(params.access_token),
    },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  return cliente;
}

/** Código corto, sin letras que se confundan (I, L, O). */
export function nuevoCodigo(): string {
  const letras = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const n = new Uint32Array(5);
  crypto.getRandomValues(n);
  return Array.from(n, (v) => letras[v % letras.length]).join("");
}

/* ------------------------- mensajes ------------------------- */

/** Lo justo de una slide para rearmarla en el celular (la rica solo si ya está lista). */
export type SlidePublica = Pick<Slide, "id" | "tema" | "tipo" | "titulo" | "idea" | "puntos" | "dato" | "versionBase"> & {
  rica: { estado: Slide["rica"]["estado"]; html: string | null; version: number };
};

export type LienzoPublico = {
  orden: string[];
  actual: string | null;
  paleta: Brief["paleta"];
  slides: Record<string, SlidePublica>;
};

export type ReelPublico = { id: string; titulo: string; url: string; duracionMs: number; texto: string };

export type EstadoCharla = { vivo: boolean; inicio: number | null };

export type Subtitulo = { parcial: string; final: string };

export type Instantanea = { estado: EstadoCharla; lienzo: LienzoPublico | null; reels: ReelPublico[]; sub: Subtitulo };

export function lienzoPublico(l: EstadoLienzo, paleta: Brief["paleta"]): LienzoPublico {
  const slides: Record<string, SlidePublica> = {};
  for (const id of l.orden) {
    const s = l.slides[id];
    if (!s) continue;
    slides[id] = {
      id: s.id,
      tema: s.tema,
      tipo: s.tipo,
      titulo: s.titulo,
      idea: s.idea,
      puntos: s.puntos,
      dato: s.dato,
      versionBase: s.versionBase,
      rica: { estado: s.rica.estado, html: s.rica.estado === "lista" ? s.rica.html : null, version: s.rica.version },
    };
  }
  return { orden: l.orden, actual: l.actual, paleta, slides };
}

export const canalDe = (codigo: string) => `charla:${codigo}`;

/* ------------------------- estudio (emite) ------------------------- */

/** Como mucho un envío del tablero / subtítulo cada tanto (el primero sale al instante, el último siempre sale). */
const FRENO_MS = 120;
/** «Sigo acá»: deja que los celulares noten mensajes perdidos y que el estudio sigue vivo. */
const LATIDO_MS = 4000;
/** Varios «hola» seguidos (entra una fila entera por QR) se contestan con una sola foto. */
const JUNTAR_HOLAS_MS = 150;

/** Slide del estudio, vista desde el emisor: alcanza con la forma. */
type TableroEstudio = { orden: string[]; actual: string | null; slides: Record<string, SlideFuente | undefined> };

/**
 * Lado del speaker del enlace en vivo (protocolo v2, `src/core/dominio/enlace.ts`).
 * La lógica (qué mandar, numeración, deltas de código, foto) es pura y vive en `src/core/publico/emision.ts`;
 * acá están los timers y Supabase.
 */
export class Emisor {
  private canal: RealtimeChannel | null = null;
  private emision: EstadoEmision = emisionInicial();
  /** Época: cambia en cada carga del estudio, así los celulares saben que es otra emisión. */
  private epoca = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  private conectado = false;
  private pendiente: { tablero: TableroEstudio; paleta: Brief["paleta"]; parciales: Record<string, string>; desde: number } | null = null;
  private subPendiente: { sub: Subtitulo; desde: number } | null = null;
  private espera: ReturnType<typeof setTimeout> | null = null;
  private ultimoEnvio = 0;
  private esperaFoto: ReturnType<typeof setTimeout> | null = null;
  private latidos: ReturnType<typeof setInterval> | null = null;
  private ultimoNumerado = 0;

  constructor(
    readonly codigo: string,
    private alEstado: (s: "conectando" | "conectado" | "error") => void,
  ) {
    const sb = supabase();
    if (!sb) return;
    this.alEstado("conectando");
    this.canal = sb.channel(canalDe(codigo), { config: { broadcast: { self: false, ack: false } } });
    this.canal.on("broadcast", { event: EVENTO_PUBLICO }, ({ payload }) => this.alPedido(payload));
    this.canal.subscribe((s) => {
      if (s === "SUBSCRIBED") {
        this.conectado = true;
        this.alEstado("conectado");
        // Al abrir (o reabrir tras un corte del estudio) todos se ponen al día.
        this.mandarFoto();
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
        this.conectado = false;
        this.alEstado("error");
      }
    });
    this.latidos = setInterval(() => {
      if (Date.now() - this.ultimoNumerado >= LATIDO_MS - 200) this.enviar([latido(this.emision)]);
    }, LATIDO_MS);
  }

  /** `t`: reloj del estudio cuando pasó lo que se cuenta (no cuando salió): la latencia incluye el freno. */
  private enviar(cuerpos: CuerpoEstudio[], t = Date.now()) {
    if (!this.canal || !this.conectado) return;
    for (const c of cuerpos) {
      if ("n" in c && c.k !== "latido") this.ultimoNumerado = Date.now();
      void this.canal.send({ type: "broadcast", event: EVENTO_ESTUDIO, payload: ensobrar(c, this.epoca, t) });
    }
  }

  private mandarFoto() {
    this.vaciar();
    this.enviar([foto(this.emision)]);
  }

  private alPedido(payload: unknown) {
    const leido = leerMensajePublico(payload);
    if (!leido.ok) return;
    const r = atenderPedido(this.emision, leido.mensaje, Date.now());
    this.emision = r.estado;
    this.enviar(r.mensajes);
    if (r.foto && !this.esperaFoto) {
      this.esperaFoto = setTimeout(() => {
        this.esperaFoto = null;
        this.mandarFoto();
      }, JUNTAR_HOLAS_MS);
    }
  }

  /** Manda lo que haya pendiente (tablero, código, subtítulo). */
  private vaciar() {
    if (this.espera) clearTimeout(this.espera);
    this.espera = null;
    this.ultimoEnvio = Date.now();
    const p = this.pendiente;
    if (p) {
      this.pendiente = null;
      const [emision, mensajes] = emitirTablero(this.emision, p.tablero, p.paleta, p.parciales);
      this.emision = emision;
      this.enviar(mensajes, p.desde);
    }
    const s = this.subPendiente;
    if (s) {
      this.subPendiente = null;
      const [emision, mensajes] = emitirSub(this.emision, s.sub);
      this.emision = emision;
      this.enviar(mensajes, s.desde);
    }
  }

  private programar() {
    if (this.espera) return;
    const falta = FRENO_MS - (Date.now() - this.ultimoEnvio);
    if (falta <= 0) this.vaciar();
    else this.espera = setTimeout(() => this.vaciar(), falta);
  }

  estado(e: EstadoCharla) {
    this.vaciar();
    const [emision, mensajes] = emitirEstado(this.emision, e);
    this.emision = emision;
    this.enviar(mensajes);
  }

  /** Parciales con freno; la frase final sale al instante. */
  subtitulo(s: Subtitulo) {
    this.subPendiente = { sub: s, desde: this.subPendiente?.desde ?? Date.now() };
    if (!s.parcial) this.vaciar();
    else this.programar();
  }

  /**
   * El tablero del estudio y el código que el artista va escribiendo (`parciales`, por id de slide).
   * Sale solo lo que cambió: la slide base apenas el director la decide y el código por deltas.
   */
  tablero(l: TableroEstudio, paleta: Brief["paleta"], parciales: Record<string, string> = {}) {
    this.pendiente = { tablero: l, paleta, parciales, desde: this.pendiente?.desde ?? Date.now() };
    this.programar();
  }

  /** Compatibilidad: foto del tablero ya proyectada (el código viaja recién cuando la interactiva está lista). */
  lienzo(l: LienzoPublico) {
    this.tablero(l, l.paleta);
  }

  /** Mundo de la escena viva (/vivo?escena=1). Sale al instante y solo si cambió; null = sin escena. */
  visual(f: FotoVisual | null) {
    this.vaciar();
    const [emision, mensajes] = emitirVisual(this.emision, f);
    this.emision = emision;
    this.enviar(mensajes);
  }

  reel(r: ReelPublico) {
    const [emision, mensajes] = emitirReel(this.emision, r);
    this.emision = emision;
    this.enviar(mensajes);
  }

  /** Sube el video del reel al bucket público. Si falla, devuelve null y el reel queda local. */
  async subirReel(blob: Blob, id: string, tipo: string): Promise<string | null> {
    const sb = supabase();
    if (!sb) return null;
    const ext = tipo.includes("mp4") ? "mp4" : "webm";
    const ruta = `${this.codigo}/${id}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from(BUCKET_CLIPS).upload(ruta, blob, { contentType: tipo.split(";")[0], upsert: true });
    if (error) return null;
    return sb.storage.from(BUCKET_CLIPS).getPublicUrl(ruta).data.publicUrl;
  }

  cerrar() {
    if (this.espera) clearTimeout(this.espera);
    if (this.esperaFoto) clearTimeout(this.esperaFoto);
    if (this.latidos) clearInterval(this.latidos);
    const sb = supabase();
    if (sb && this.canal) void sb.removeChannel(this.canal);
    this.canal = null;
  }
}

/* ------------------------- celular (escucha) ------------------------- */

/**
 * Un cliente de Realtime NUEVO para cada intento de conexión del celular: reconectar es tirar el
 * socket entero y abrir otro (lo único confiable al volver de segundo plano o tras un corte).
 * La reconexión la decide `src/core/publico/recepcion.ts`, por eso la propia del cliente no se usa.
 */
export function nuevoRealtime(): RealtimeClient | null {
  if (!publicoDisponible) return null;
  return new RealtimeClient(`${URL!.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: CLAVE! }, timeout: 8000, heartbeatIntervalMs: 15_000 });
}

/* ------------------------- vestíbulo: ¿hay una charla en vivo? ------------------------- */

const VESTIBULO = "charlas";

/** El estudio contesta «estoy en vivo» a quien pregunte. Devuelve cómo dejar de anunciar. */
export function anunciarCharla(codigo: string, titulo: () => string): () => void {
  const sb = supabase();
  if (!sb) return () => {};
  const canal = sb.channel(VESTIBULO, { config: { broadcast: { self: false } } });
  const avisar = () => void canal.send({ type: "broadcast", event: "vivo", payload: { codigo, titulo: titulo() } });
  canal.on("broadcast", { event: "quien" }, avisar);
  canal.subscribe((s) => s === "SUBSCRIBED" && avisar());
  return () => void sb.removeChannel(canal);
}

/** Pregunta en el vestíbulo si hay alguna charla en vivo. Null si nadie contesta a tiempo. */
export function buscarCharlaEnVivo(esperaMs = 1800): Promise<string | null> {
  const sb = supabase();
  if (!sb) return Promise.resolve(null);
  return new Promise((resolve) => {
    const canal = sb.channel(VESTIBULO, { config: { broadcast: { self: false } } });
    const fin = (codigo: string | null) => {
      clearTimeout(t);
      void sb.removeChannel(canal);
      resolve(codigo);
    };
    const t = setTimeout(() => fin(null), esperaMs);
    canal.on("broadcast", { event: "vivo" }, ({ payload }) => fin(String(payload?.codigo ?? "") || null));
    canal.subscribe((s) => s === "SUBSCRIBED" && void canal.send({ type: "broadcast", event: "quien", payload: {} }));
  });
}
