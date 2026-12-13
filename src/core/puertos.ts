import type { CharlaCompleta, CharlaGuardada, EstadoReelGuardado, ReelGuardado, ResumenDeCharla, SlideGuardada } from "./dominio/archivo";
import type { Brief, Paleta } from "./dominio/brief";
import type { Lectura } from "./dominio/lectura";
import type { EventoPublico } from "./dominio/protocolo";
import type { ReelCortado } from "./dominio/reel";
import type { Segmento } from "./dominio/segmento";
import type { Modo } from "./dominio/sesion";
import type { EstadoLienzo, Slide } from "./dominio/slide";

/**
 * Puertos: lo que el core NECESITA del mundo, dicho en términos del dominio.
 * Cada servicio externo (navegador, OpenAI/Claude, Supabase, MediaRecorder) entra por acá,
 * envuelto en un adaptador (src/core/adaptadores). Cambiar de proveedor = otro adaptador.
 * Los tests usan implementaciones de mentira de estas mismas interfaces.
 */

/** Voz → segmentos. Hoy: reconocimiento del navegador. Mañana: ElevenLabs Scribe. */
export interface ReconocedorDeVoz {
  disponible(): boolean;
  iniciar(
    sessionId: string,
    oyente: {
      /** Texto todavía inestable (subtítulo en gris). */
      alParcial: (texto: string) => void;
      /** Frase cerrada, con tiempos relativos al inicio. */
      alFinal: (segmento: Segmento) => void;
      alError: (mensaje: string) => void;
    },
  ): void;
  detener(): void;
}

export type PedidoLectura = {
  brief: Brief;
  lienzo: EstadoLienzo;
  tMs: number;
  ventana: string;
  nuevo: string;
  segundos: number;
};

export type PedidoRica = {
  slide: Slide;
  brief: Brief;
  /** Si es un reintento: el error que dio y el código que falló. */
  reintento: { error: string; codigo: string | null } | null;
};

/**
 * Motor de slides. Dos trabajos:
 * - director: lee la charla y decide qué hacer con el tablero (rápido, JSON);
 * - artista: escribe el código de la slide rica (lento, en streaming).
 * El core valida la lectura con LecturaSchema: el adaptador puede devolver lo que mande el modelo.
 */
export interface MotorDeSlides {
  leer(pedido: PedidoLectura, signal?: AbortSignal): Promise<Lectura>;
  generarRica(pedido: PedidoRica, alParcial: (texto: string) => void, signal: AbortSignal): Promise<{ html: string; ms: number }>;
}

export type ConexionCanal = "conectando" | "conectado" | "error";

/** Estudio → público. Tiene que responderle la foto completa al que entra tarde. */
export interface CanalEmisor {
  disponible(): boolean;
  abrir(codigo: string, alConexion: (c: ConexionCanal) => void): void;
  publicar(evento: EventoPublico): void;
  cerrar(): void;
}

/** Público ← estudio. Entrega eventos ya validados. Devuelve cómo desconectarse. */
export interface CanalReceptor {
  disponible(): boolean;
  conectar(
    codigo: string,
    oyente: {
      alEvento: (evento: EventoPublico) => void;
      alConexion: (c: "conectando" | "esperando" | "conectado" | "error" | "desactualizado") => void;
    },
  ): () => void;
}

/** Dónde quedan los videos de los reels. Devuelve la URL pública, o null si no se pudo. */
export interface AlmacenDeClips {
  subir(clip: { codigo: string; id: string; tipo: string; video: Blob }): Promise<string | null>;
}

/**
 * Dónde quedan guardadas las charlas de una cuenta (docs/datos.md). Hoy: Postgres + Storage de
 * Supabase, con RLS: cada método actúa como la cuenta que inició sesión y falla (rechaza) si no puede.
 * Los ids los pone quien llama (nacen en el navegador): guardar dos veces lo mismo no duplica.
 */
export interface RepositorioDeCharlas {
  /** Abre la charla al salir en vivo. */
  crear(charla: { id: string; codigo: string; speakerId: string; titulo: string | null; empezoEn: string; paleta: Paleta | null }): Promise<void>;
  /** Crea o actualiza slides (por id). */
  guardarSlides(slides: SlideGuardada[]): Promise<void>;
  /** Sube un archivo al bucket de clips y devuelve su URL pública. */
  subirClip(ruta: string, archivo: Blob, tipo: string): Promise<string>;
  /** Crea o actualiza un reel (por id). */
  guardarReel(reel: ReelGuardado): Promise<void>;
  /** Cierra la charla: pasa a «terminada». */
  cerrar(id: string, cierre: { terminoEn: string; duracionS: number }): Promise<void>;

  /** Las charlas de la cuenta, de la más nueva a la más vieja. */
  listar(): Promise<ResumenDeCharla[]>;
  /** Una charla con sus slides y reels. Null si no existe o no es de la cuenta. */
  leer(id: string): Promise<CharlaCompleta | null>;
  renombrar(id: string, titulo: string): Promise<void>;
  /** Cambia el estado de un reel. Descartarlo no borra el video (se puede recuperar). */
  marcarReel(id: string, estado: EstadoReelGuardado): Promise<void>;
  /** Publica la charla y sus reels aprobados, todo junto. */
  publicar(id: string): Promise<CharlaGuardada>;
  despublicar(id: string): Promise<CharlaGuardada>;
  borrar(id: string): Promise<void>;
}

/** Graba la cámara por tramos. Cada tramo cerrado es un reel. */
export interface GrabadorDeReels {
  iniciar(alReel: (reel: ReelCortado, video: Blob) => void): void;
  /** Suma una frase al texto del tramo en curso. Con el segmento, también a los subtítulos quemados. */
  anotar(frase: string, segmento?: Segmento): void;
  /** Texto todavía no confirmado, para los subtítulos quemados (si el grabador los dibuja). */
  parcial?(texto: string): void;
  /** Cierra el tramo en curso con ese título. False si era demasiado corto y se sigue grabando. */
  cortar(titulo: string): boolean;
  detener(tituloFinal?: string): void;
}

/** Tiempo. Se inyecta para que los tests no dependan del reloj real. */
export interface Reloj {
  /** Reloj de pared en ms. */
  ahora(): number;
  /** Ejecuta `fn` dentro de `ms`. Devuelve cómo cancelarlo. */
  esperar(ms: number, fn: () => void): () => void;
}

export type Puertos = {
  voz: ReconocedorDeVoz;
  /** Un motor por modo. */
  motores: Record<Modo, MotorDeSlides>;
  canal: CanalEmisor;
  clips: AlmacenDeClips;
  grabador: GrabadorDeReels;
  reloj: Reloj;
  /** Identificadores y códigos de sala. */
  azar: (cuantos: number) => ArrayLike<number>;
};
