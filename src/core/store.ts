/**
 * Store mínimo: un estado inmutable, un reductor puro y una cola de eventos.
 * No sabe nada de React ni del dominio; se usa para la sesión en vivo y para la vista del público.
 *
 * - `despachar(evento)` aplica el reductor y avisa a los suscriptores.
 * - El reductor puede devolver EFECTOS (datos que describen algo a hacer afuera: llamar al motor,
 *   cortar un reel). El store no los ejecuta: se los pasa a quien se anotó con `alEfecto`.
 * - Despachar desde un suscriptor o desde un efecto es seguro: el evento se encola.
 */
export type Reductor<E, Ev, Ef = never> = (estado: E, evento: Ev, ahora: number) => readonly [E, readonly Ef[]] | E;

export type Store<E, Ev, Ef = never> = {
  obtener: () => E;
  despachar: (evento: Ev) => void;
  /** Avisa después de cada cambio de estado. Devuelve cómo dejar de escuchar. */
  suscribir: (fn: () => void) => () => void;
  alEfecto: (fn: (efecto: Ef) => void) => () => void;
  /** Mira cada evento ya aplicado (registro, depuración, grabar una sesión para reproducirla). */
  alEvento: (fn: (evento: Ev, estado: E) => void) => () => void;
};

export function crearStore<E, Ev, Ef = never>(
  reducir: Reductor<E, Ev, Ef>,
  inicial: E,
  opciones: { ahora?: () => number } = {},
): Store<E, Ev, Ef> {
  const ahora = opciones.ahora ?? Date.now;
  let estado = inicial;
  const suscriptores = new Set<() => void>();
  const ejecutores = new Set<(efecto: Ef) => void>();
  const espias = new Set<(evento: Ev, estado: E) => void>();
  const cola: Ev[] = [];
  let procesando = false;

  const anotar = <T>(conjunto: Set<T>, fn: T) => {
    conjunto.add(fn);
    return () => void conjunto.delete(fn);
  };

  function despachar(evento: Ev) {
    cola.push(evento);
    if (procesando) return;
    procesando = true;
    try {
      while (cola.length > 0) {
        const ev = cola.shift() as Ev;
        const salida = reducir(estado, ev, ahora());
        const [siguiente, efectos] = Array.isArray(salida) ? (salida as readonly [E, readonly Ef[]]) : [salida as E, []];
        const cambio = siguiente !== estado;
        estado = siguiente;
        espias.forEach((fn) => fn(ev, estado));
        if (cambio) [...suscriptores].forEach((fn) => fn());
        for (const efecto of efectos) [...ejecutores].forEach((fn) => fn(efecto));
      }
    } finally {
      procesando = false;
    }
  }

  return {
    obtener: () => estado,
    despachar,
    suscribir: (fn) => anotar(suscriptores, fn),
    alEfecto: (fn) => anotar(ejecutores, fn),
    alEvento: (fn) => anotar(espias, fn),
  };
}

/**
 * Lector con memoria para `useSyncExternalStore`: devuelve SIEMPRE la misma referencia
 * mientras lo seleccionado no cambie (según `igual`), aunque cambie otra parte del estado.
 */
export function crearLector<E, S>(
  obtener: () => E,
  selector: (estado: E) => S,
  igual: (a: S, b: S) => boolean = Object.is,
): () => S {
  let memo: { estado: E; valor: S } | null = null;
  return () => {
    const estado = obtener();
    if (memo && memo.estado === estado) return memo.valor;
    const valor = selector(estado);
    memo = { estado, valor: memo && igual(memo.valor, valor) ? memo.valor : valor };
    return memo.valor;
  };
}

/** Igualdad de un nivel, para selectores que arman un objeto o un arreglo. */
export function superficial<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const ka = Object.keys(a) as (keyof T)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k]));
}
