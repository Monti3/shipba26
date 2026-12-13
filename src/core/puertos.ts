import type { Brief } from "./dominio/brief";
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
