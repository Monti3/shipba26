import type { Reloj } from "../puertos";

export const relojDelSistema: Reloj = {
  ahora: () => Date.now(),
  esperar(ms, fn) {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

export const azarDelSistema = (cuantos: number) => crypto.getRandomValues(new Uint32Array(cuantos));
