import {
  alConfirmar,
  alPasarElTiempo,
  alPresentarse,
  alSaludar,
  armarToken,
  aBase64Url,
  BYTES_SECRETO,
  CableCamara,
  emparejamientoInicial,
  leerToken,
  MensajeCelular,
  MensajePc,
  revisarToken,
  siguienteOrden,
  Sobre,
  VENCE_EMPAREJAR_MS,
  type EstadoEmparejamiento,
  type MotivoRechazo,
} from "@/core/dominio/camara";
import { abrir, bytesAlAzar, canalDeCamara, claveCompartida, huellaDe, nuevoParDeClaves, sellar, type ParDeClaves } from "./cripto";

/**
 * Enlace de señalización entre la PC (anfitrión) y el celular: saludo, verificación y
 * mensajes sellados. No sabe de WebRTC ni de Supabase: el canal llega como `AbrirSenal`
 * (Supabase Realtime en producción, uno en memoria en los tests).
 */

export type EstadoSenal = "conectada" | "caida";
export interface Senal {
  enviar(mensaje: unknown): void;
  cerrar(): void;
}
export type AbrirSenal = (canal: string, al: { mensaje: (m: unknown) => void; estado: (e: EstadoSenal) => void }) => Senal;

export type Cuentas = {
  /** Id de la cuenta de speaker en este dispositivo, o null si no hay sesión. */
  propia: () => Promise<string | null>;
  /** Prueba de la sesión para mandarle al otro par (el JWT de Supabase), o null. */
  prueba: () => Promise<string | null>;
  /** Devuelve el id de la cuenta dueña de esa prueba, o null si no se pudo verificar. */
  verificar: (prueba: string) => Promise<string | null>;
};

export const SIN_CUENTAS: Cuentas = { propia: async () => null, prueba: async () => null, verificar: async () => null };

/* ------------------------- PC ------------------------- */

type EventosAnfitrion = {
  emparejamiento: (e: EstadoEmparejamiento) => void;
  /** Un celular espera que el speaker lo acepte. */
  porConfirmar: (dispositivo: string) => void;
  aceptado: (dispositivo: string) => void;
  /** Alguien intentó entrar y se lo rechazó (QR reusado, vencido, otra cuenta). */
  intento: (motivo: MotivoRechazo) => void;
  mensaje: (m: MensajeCelular) => void;
  senal: (e: EstadoSenal) => void;
};

type OpcionesAnfitrion = {
  abrir: AbrirSenal;
  ahora?: () => number;
  cuentas?: Cuentas;
  /** En vivo el speaker confirma al celular antes de que entre video. */
  pideConfirmar?: () => boolean;
  /** La PC quiere además el audio del celular. */
  quiereAudio?: () => boolean;
  venceEnMs?: number;
  al: EventosAnfitrion;
};

export class EnlaceAnfitrion {
  private estado: EstadoEmparejamiento;
  private clave: CryptoKey | null = null;
  private senal: Senal | null = null;
  private ultimoRecibido = 0;
  private ultimoEnviado = 0;
  private pendiente: { dispositivo: string } | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private cerrado = false;

  private constructor(
    readonly token: string,
    readonly venceMs: number,
    private par: ParDeClaves,
    private o: OpcionesAnfitrion,
  ) {
    this.estado = emparejamientoInicial(venceMs);
  }

  static async crear(o: OpcionesAnfitrion): Promise<EnlaceAnfitrion> {
    const ahora = (o.ahora ?? Date.now)();
    const par = await nuevoParDeClaves();
    // El vencimiento viaja en segundos: se redondea para que la PC y el token digan lo mismo.
    const venceMs = Math.floor((ahora + (o.venceEnMs ?? VENCE_EMPAREJAR_MS)) / 1000) * 1000;
    const token = armarToken({ venceMs, secreto: bytesAlAzar(BYTES_SECRETO), huella: await huellaDe(par.publica) });
    const enlace = new EnlaceAnfitrion(token, venceMs, par, o);
    const canal = await canalDeCamara(token);
    // Los mensajes se atienden de a uno y en orden (descifrar es asíncrono).
    enlace.senal = o.abrir(canal, {
      mensaje: (m) => void (enlace.cola = enlace.cola.then(() => enlace.recibir(m)).catch(() => {})),
      estado: (e) => o.al.senal(e),
    });
    enlace.reloj = setInterval(() => enlace.cambiar(alPasarElTiempo(enlace.estado, enlace.ahora())), 1000);
    return enlace;
  }

  private ahora() {
    return (this.o.ahora ?? Date.now)();
  }

  emparejamiento(): EstadoEmparejamiento {
    return this.estado;
  }

  private cambiar(e: EstadoEmparejamiento) {
    if (e === this.estado) return;
    this.estado = e;
    this.o.al.emparejamiento(e);
  }

  private async recibir(crudo: unknown) {
    if (this.cerrado) return;
    const cable = CableCamara.safeParse(crudo);
    if (!cable.success) return;
    const m = cable.data;

    if (m.t === "hola") {
      const { estado, respuesta } = alSaludar(this.estado, { par: m.clave, ahora: this.ahora() });
      if (respuesta !== "bienvenida") {
        this.cambiar(estado);
        this.o.al.intento(respuesta);
        return this.senal?.enviar({ t: "rechazo", para: m.clave, motivo: respuesta } satisfies CableCamara);
      }
      if (!this.clave || this.estado.fase !== "tomado") {
        const clave = await claveCompartida(this.par.privada, m.clave, this.token);
        // Una clave que no es un punto válido de la curva no toma el token.
        if (!clave) return;
        this.clave = clave;
      }
      this.cambiar(estado);
      return this.senal?.enviar({ t: "bienvenida", para: m.clave, clave: this.par.publica } satisfies CableCamara);
    }

    if (m.t !== "s" || m.de !== "cel" || !this.clave || this.estado.fase !== "tomado") return;
    const sobre = Sobre.safeParse(await abrir(this.clave, "cel", m.iv, m.c));
    if (!sobre.success || sobre.data.n <= this.ultimoRecibido) return;
    const mensaje = MensajeCelular.safeParse(sobre.data.m);
    if (!mensaje.success) return;
    this.ultimoRecibido = sobre.data.n;

    if (mensaje.data.tipo === "listo") return this.presentar(mensaje.data.dispositivo, mensaje.data.cuenta);
    if (this.estado.aceptado) this.o.al.mensaje(mensaje.data);
  }

  private async presentar(dispositivo: string, prueba: string | null) {
    if (this.estado.fase !== "tomado") return;
    const cuentas = this.o.cuentas ?? SIN_CUENTAS;
    const cuentaPc = await cuentas.propia();
    // Con sesión en la PC, una prueba que no verifica cuenta como «otra cuenta».
    const cuentaCelular = prueba ? ((await cuentas.verificar(prueba)) ?? (cuentaPc ? "sin-verificar" : null)) : null;
    if (this.cerrado || this.estado.fase !== "tomado") return;
    const { estado, respuesta } = alPresentarse(this.estado, { par: this.estado.par, cuentaPc, cuentaCelular, pideConfirmar: this.o.pideConfirmar?.() ?? false });
    this.cambiar(estado);
    if (respuesta === "aceptar") {
      this.enviar({ tipo: "aceptado", audio: this.o.quiereAudio?.() ?? false });
      return this.o.al.aceptado(dispositivo);
    }
    if (respuesta === "confirmar") {
      this.pendiente = { dispositivo };
      this.enviar({ tipo: "espera" });
      return this.o.al.porConfirmar(dispositivo);
    }
    this.enviar({ tipo: "rechazo", motivo: respuesta });
    this.o.al.intento(respuesta);
  }

  /** El speaker acepta (o no) al celular que espera. */
  confirmar(acepta: boolean) {
    const pendiente = this.pendiente;
    if (!pendiente || this.estado.fase !== "tomado") return;
    this.pendiente = null;
    if (!acepta) this.enviar({ tipo: "rechazo", motivo: "rechazado" });
    this.cambiar(alConfirmar(this.estado, acepta));
    if (acepta) {
      this.enviar({ tipo: "aceptado", audio: this.o.quiereAudio?.() ?? false });
      this.o.al.aceptado(pendiente.dispositivo);
    }
  }

  enviar(m: MensajePc) {
    const clave = this.clave;
    if (!clave || this.cerrado) return;
    const n = (this.ultimoEnviado = siguienteOrden(this.ultimoEnviado, this.ahora()));
    void sellar(clave, "pc", { n, m }).then((s) => !this.cerrado && this.senal?.enviar({ t: "s", de: "pc", ...s } satisfies CableCamara));
  }

  /** Avisa al celular y deja de escuchar. El token no vuelve a servir. */
  cerrar() {
    if (this.cerrado) return;
    const clave = this.clave;
    const senal = this.senal;
    const n = siguienteOrden(this.ultimoEnviado, this.ahora());
    this.cerrado = true;
    if (this.reloj) clearInterval(this.reloj);
    this.estado = { fase: "cerrado" };
    if (clave && senal) void sellar(clave, "pc", { n, m: { tipo: "chau" } satisfies MensajePc }).then((s) => senal.enviar({ t: "s", de: "pc", ...s })).finally(() => setTimeout(() => senal.cerrar(), 300));
    else senal?.cerrar();
  }
}

/* ------------------------- celular ------------------------- */

type EventosCelular = {
  /** La PC es la del QR y ya hay canal sellado. */
  emparejado: () => void;
  /** La PC pide que el speaker confirme en su pantalla. */
  espera: () => void;
  aceptado: (p: { audio: boolean }) => void;
  rechazo: (motivo: MotivoRechazo) => void;
  mensaje: (m: MensajePc) => void;
  senal: (e: EstadoSenal) => void;
};

type OpcionesCelular = {
  token: string;
  abrir: AbrirSenal;
  /** Par de claves de este celular. Si falta, se genera uno. */
  par?: ParDeClaves;
  /** Este celular ya se había emparejado con este token (recarga de la pestaña). */
  reconexion?: boolean;
  dispositivo: string;
  ahora?: () => number;
  cuentas?: Cuentas;
  /** Cuánto se insiste con el saludo antes de dar a la PC por ausente. */
  esperaMs?: number;
  al: EventosCelular;
};

export class EnlaceCelular {
  private clave: CryptoKey | null = null;
  private senal: Senal | null = null;
  private ultimoRecibido = 0;
  private ultimoEnviado = 0;
  private insistir: ReturnType<typeof setInterval> | null = null;
  private limite: ReturnType<typeof setTimeout> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private aceptado = false;
  private cerrado = false;

  private constructor(
    readonly par: ParDeClaves,
    private huella: string,
    private o: OpcionesCelular,
  ) {}

  /** Null (con el motivo por `rechazo`) si el token no tiene forma o ya venció. */
  static async crear(o: OpcionesCelular): Promise<EnlaceCelular | null> {
    const ahora = (o.ahora ?? Date.now)();
    const par = o.par ?? (await nuevoParDeClaves());
    const revision = revisarToken(o.token, ahora);
    // Un token vencido igual se intenta si este celular ya estaba emparejado (recarga): decide la PC.
    if (!revision.ok && !(revision.motivo === "vencido" && o.reconexion)) {
      o.al.rechazo(revision.motivo);
      return null;
    }
    const huella = leerToken(o.token)?.huella;
    if (!huella) {
      o.al.rechazo("formato");
      return null;
    }
    const enlace = new EnlaceCelular(par, huella, o);
    const canal = await canalDeCamara(o.token);
    enlace.senal = o.abrir(canal, {
      mensaje: (m) => void (enlace.cola = enlace.cola.then(() => enlace.recibir(m)).catch(() => {})),
      estado: (e) => {
        o.al.senal(e);
        // Al volver la señalización se saluda otra vez: la PC contesta y se retoma.
        if (e === "conectada") enlace.saludar();
      },
    });
    return enlace;
  }

  private ahora() {
    return (this.o.ahora ?? Date.now)();
  }

  private saludar() {
    if (this.cerrado) return;
    const hola = () => this.senal?.enviar({ t: "hola", clave: this.par.publica } satisfies CableCamara);
    this.soltarEspera();
    hola();
    this.insistir = setInterval(hola, 1500);
    if (!this.aceptado) {
      this.limite = setTimeout(() => {
        this.soltarEspera();
        this.o.al.rechazo("sin-estudio");
      }, this.o.esperaMs ?? 12_000);
    }
  }

  private soltarEspera() {
    if (this.insistir) clearInterval(this.insistir);
    if (this.limite) clearTimeout(this.limite);
    this.insistir = this.limite = null;
  }

  private async recibir(crudo: unknown) {
    if (this.cerrado) return;
    const cable = CableCamara.safeParse(crudo);
    if (!cable.success) return;
    const m = cable.data;

    if (m.t === "rechazo") {
      // Sin canal sellado todavía, un rechazo solo vale si es para este celular.
      if (m.para !== this.par.publica || this.clave) return;
      this.soltarEspera();
      return this.o.al.rechazo(m.motivo);
    }

    if (m.t === "bienvenida") {
      if (m.para !== this.par.publica) return;
      // La clave tiene que ser la de la PC que mostró el QR: su huella está en el token.
      if (aBase64Url(await huellaDe(m.clave).catch(() => new Uint8Array())) !== this.huella) {
        // Puede ser un impostor colándose: se sigue esperando a la PC verdadera.
        return;
      }
      const clave = await claveCompartida(this.par.privada, m.clave, this.o.token);
      if (!clave) return;
      const primera = !this.clave;
      this.clave = clave;
      this.soltarEspera();
      if (primera) this.o.al.emparejado();
      const cuentas = this.o.cuentas ?? SIN_CUENTAS;
      const cuenta = await cuentas.prueba().catch(() => null);
      return this.enviar({ tipo: "listo", dispositivo: this.o.dispositivo, cuenta });
    }

    if (m.t !== "s" || m.de !== "pc" || !this.clave) return;
    const sobre = Sobre.safeParse(await abrir(this.clave, "pc", m.iv, m.c));
    if (!sobre.success || sobre.data.n <= this.ultimoRecibido) return;
    const mensaje = MensajePc.safeParse(sobre.data.m);
    if (!mensaje.success) return;
    this.ultimoRecibido = sobre.data.n;

    if (mensaje.data.tipo === "espera") return this.o.al.espera();
    if (mensaje.data.tipo === "rechazo") return this.o.al.rechazo(mensaje.data.motivo);
    if (mensaje.data.tipo === "aceptado") {
      this.aceptado = true;
      return this.o.al.aceptado({ audio: mensaje.data.audio });
    }
    if (this.aceptado) this.o.al.mensaje(mensaje.data);
  }

  enviar(m: MensajeCelular) {
    const clave = this.clave;
    if (!clave || this.cerrado) return;
    const n = (this.ultimoEnviado = siguienteOrden(this.ultimoEnviado, this.ahora()));
    void sellar(clave, "cel", { n, m }).then((s) => !this.cerrado && this.senal?.enviar({ t: "s", de: "cel", ...s } satisfies CableCamara));
  }

  /** `avisar`: le dice «chau» a la PC (desconexión a propósito). Sin aviso, la PC lo toma como un corte. */
  cerrar(avisar = true) {
    if (this.cerrado) return;
    const clave = this.clave;
    const senal = this.senal;
    const n = siguienteOrden(this.ultimoEnviado, this.ahora());
    this.cerrado = true;
    this.soltarEspera();
    if (avisar && clave && senal) void sellar(clave, "cel", { n, m: { tipo: "chau" } satisfies MensajeCelular }).then((s) => senal.enviar({ t: "s", de: "cel", ...s })).finally(() => setTimeout(() => senal.cerrar(), 300));
    else senal?.cerrar();
  }
}
