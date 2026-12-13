import type { Lectura } from "../dominio/lectura";
import type { EventoPublico } from "../dominio/protocolo";
import type { ReelCortado } from "../dominio/reel";
import type { Segmento } from "../dominio/segmento";
import type { ConexionCanal, PedidoLectura, PedidoRica, Puertos } from "../puertos";

type Pendiente<P, R> = { pedido: P; resolver: (r: R) => void; rechazar: (e: Error) => void; signal?: AbortSignal };

/**
 * Puertos de mentira, manejados a mano desde el test: cada pedido al motor queda pendiente
 * hasta que el test lo contesta, y el reloj solo avanza cuando se lo piden.
 */
export function puertosFalsos(opciones: { conPublico?: boolean } = {}) {
  let ahora = 1_000;
  const timers: { en: number; fn: () => void; vivo: boolean }[] = [];
  let voz: { alParcial: (t: string) => void; alFinal: (s: Segmento) => void; alError: (m: string) => void } | null = null;
  let alReel: ((r: ReelCortado, video: Blob) => void) | null = null;
  let alConexion: ((c: ConexionCanal) => void) | null = null;

  const mundo = {
    lecturas: [] as Pendiente<PedidoLectura, Lectura>[],
    ricas: [] as (Pendiente<PedidoRica, { html: string; ms: number }> & { alParcial: (t: string) => void })[],
    publicados: [] as EventoPublico[],
    subidas: [] as { codigo: string; id: string }[],
    cortes: [] as string[],
    anotado: [] as string[],
    urlDeSubida: "https://clips/reel.mp4" as string | null,
    vozActiva: false,
    grabando: false,
    canalAbierto: null as string | null,
    decir: (s: Segmento) => voz?.alFinal(s),
    balbucear: (t: string) => voz?.alParcial(t),
    entregarReel: (r: ReelCortado) => alReel?.(r, new Blob(["video"], { type: r.tipo })),
    conectarCanal: (c: ConexionCanal) => alConexion?.(c),
    /** Avanza el reloj y dispara lo que venció. */
    avanzar(ms: number) {
      ahora += ms;
      for (const t of timers.filter((x) => x.vivo && x.en <= ahora)) {
        t.vivo = false;
        t.fn();
      }
    },
    /** Deja correr las promesas pendientes. */
    asentar: () => new Promise<void>((r) => setTimeout(r, 0)),
  };

  const pendiente = <P, R>(lista: Pendiente<P, R>[], pedido: P, extra: object = {}, signal?: AbortSignal) =>
    new Promise<R>((resolver, rechazar) => void lista.push({ pedido, resolver, rechazar, signal, ...extra }));

  const motor = {
    leer: (p: PedidoLectura) => pendiente(mundo.lecturas, p),
    generarRica: (p: PedidoRica, alParcial: (t: string) => void, signal: AbortSignal) => pendiente(mundo.ricas, p, { alParcial }, signal),
  };

  const puertos: Puertos = {
    voz: {
      disponible: () => true,
      iniciar: (_id, oyente) => ((voz = oyente), void (mundo.vozActiva = true)),
      detener: () => void (mundo.vozActiva = false),
    },
    motores: { ia: motor, simulado: motor },
    canal: {
      disponible: () => opciones.conPublico ?? true,
      abrir: (codigo, fn) => ((alConexion = fn), void (mundo.canalAbierto = codigo)),
      publicar: (e) => void mundo.publicados.push(e),
      cerrar: () => void (mundo.canalAbierto = null),
    },
    clips: {
      subir: async ({ codigo, id }) => (mundo.subidas.push({ codigo, id }), mundo.urlDeSubida),
    },
    grabador: {
      iniciar: (fn) => ((alReel = fn), void (mundo.grabando = true)),
      anotar: (frase) => void mundo.anotado.push(frase),
      cortar: (titulo) => (mundo.cortes.push(titulo), true),
      detener: () => void (mundo.grabando = false),
    },
    reloj: {
      ahora: () => ahora,
      esperar(ms, fn) {
        const t = { en: ahora + ms, fn, vivo: true };
        timers.push(t);
        return () => void (t.vivo = false);
      },
    },
    azar: (n) => Array.from({ length: n }, (_, i) => i),
  };

  return { puertos, mundo };
}
