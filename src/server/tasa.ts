/**
 * Límite de tasa en memoria (ventana fija por clave).
 *
 * Es por instancia: en Vercel cada instancia lleva su propia cuenta, así que frena
 * ráfagas y abuso simple, pero no es un presupuesto global exacto. Para eso hace
 * falta un contador compartido (ver «pendientes» en el reporte de plataforma).
 */

export type ResultadoTasa = { ok: boolean; cuenta: number; limite: number; reintentarEnS: number };

type Casilla = { cuenta: number; vence: number };

export class LimitadorTasa {
  private casillas = new Map<string, Casilla>();

  constructor(private maxClaves = 20_000) {}

  /** Suma un pedido a `clave` y dice si entra en `limite` pedidos cada `ventanaMs`. */
  tocar(clave: string, limite: number, ventanaMs: number, ahora = Date.now()): ResultadoTasa {
    let c = this.casillas.get(clave);
    if (!c || c.vence <= ahora) {
      if (this.casillas.size >= this.maxClaves) this.podar(ahora);
      c = { cuenta: 0, vence: ahora + ventanaMs };
      this.casillas.set(clave, c);
    }
    c.cuenta++;
    return {
      ok: c.cuenta <= limite,
      cuenta: c.cuenta,
      limite,
      reintentarEnS: Math.max(1, Math.ceil((c.vence - ahora) / 1000)),
    };
  }

  /** Saca las ventanas vencidas; si aun así no hay lugar, vacía todo (mejor olvidar que crecer sin techo). */
  private podar(ahora: number) {
    for (const [k, c] of this.casillas) if (c.vence <= ahora) this.casillas.delete(k);
    if (this.casillas.size >= this.maxClaves) this.casillas.clear();
  }

  get claves() {
    return this.casillas.size;
  }
}
