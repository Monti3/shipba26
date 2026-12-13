"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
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
  cliente ??= createClient(URL!, CLAVE!, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 20 } } });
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
  rica: Pick<Slide["rica"], "estado" | "html" | "version" | "puntosAlPedir" | "piezas">;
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
      rica: {
        estado: s.rica.estado,
        html: s.rica.estado === "lista" ? s.rica.html : null,
        version: s.rica.version,
        puntosAlPedir: s.rica.puntosAlPedir,
        // Al público le llegan solo las piezas que ya anduvieron en la pantalla del speaker.
        piezas: s.rica.piezas?.filter((p) => p.estado === "lista"),
      },
    };
  }
  return { orden: l.orden, actual: l.actual, paleta, slides };
}

export const canalDe = (codigo: string) => `charla:${codigo}`;

/* ------------------------- estudio (emite) ------------------------- */

/**
 * Lado del speaker. Guarda la última foto de todo para contestarle al que entra tarde
 * («hola» → instantánea completa).
 */
export class Emisor {
  private canal: RealtimeChannel | null = null;
  private foto: Instantanea = { estado: { vivo: false, inicio: null }, lienzo: null, reels: [], sub: { parcial: "", final: "" } };
  private conectado = false;
  private esperaLienzo: ReturnType<typeof setTimeout> | null = null;
  private ultimoLienzo = 0;

  constructor(
    readonly codigo: string,
    private alEstado: (s: "conectando" | "conectado" | "error") => void,
  ) {
    const sb = supabase();
    if (!sb) return;
    this.alEstado("conectando");
    this.canal = sb.channel(canalDe(codigo), { config: { broadcast: { self: false, ack: false } } });
    this.canal.on("broadcast", { event: "hola" }, () => this.enviar("instantanea", this.foto));
    this.canal.subscribe((s) => {
      if (s === "SUBSCRIBED") {
        this.conectado = true;
        this.alEstado("conectado");
        this.enviar("instantanea", this.foto);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") this.alEstado("error");
    });
  }

  private enviar(event: string, payload: unknown) {
    if (!this.canal || !this.conectado) return;
    void this.canal.send({ type: "broadcast", event, payload });
  }

  estado(e: EstadoCharla) {
    this.foto.estado = e;
    this.enviar("estado", e);
  }

  subtitulo(s: Subtitulo) {
    this.foto.sub = s;
    this.enviar("sub", s);
  }

  /** Con freno: como mucho una foto del lienzo cada 400 ms (la última siempre sale). */
  lienzo(l: LienzoPublico) {
    this.foto.lienzo = l;
    if (this.esperaLienzo) return;
    const falta = Math.max(0, 400 - (Date.now() - this.ultimoLienzo));
    this.esperaLienzo = setTimeout(() => {
      this.esperaLienzo = null;
      this.ultimoLienzo = Date.now();
      this.enviar("lienzo", this.foto.lienzo);
    }, falta);
  }

  reel(r: ReelPublico) {
    this.foto.reels = [r, ...this.foto.reels.filter((x) => x.id !== r.id)];
    this.enviar("reel", r);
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
    if (this.esperaLienzo) clearTimeout(this.esperaLienzo);
    const sb = supabase();
    if (sb && this.canal) void sb.removeChannel(this.canal);
    this.canal = null;
  }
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
