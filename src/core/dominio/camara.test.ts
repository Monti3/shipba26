import { describe, expect, it } from "vitest";
import {
  aBase64Url,
  alConfirmar,
  alPasarElTiempo,
  alPresentarse,
  alSaludar,
  armarToken,
  CableCamara,
  conexionInicial,
  deBase64Url,
  emparejamientoInicial,
  etiquetaResolucion,
  leerToken,
  MensajeCelular,
  mismaCuenta,
  reducirConexion,
  revisarToken,
  siguienteOrden,
  textoConexion,
  TIEMPOS_CONEXION,
  VENCE_EMPAREJAR_MS,
  type EfectoConexion,
  type EstadoConexion,
  type EventoConexion,
} from "./camara";

const bytes = (n: number, desde = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + desde) % 256);
const AHORA = 1_800_000_000_000;

describe("base64url", () => {
  it("va y vuelve con cualquier largo", () => {
    for (let n = 0; n < 40; n++) expect(Array.from(deBase64Url(aBase64Url(bytes(n))) ?? [])).toEqual(Array.from(bytes(n)));
  });
  it("rechaza letras de afuera del alfabeto", () => {
    expect(deBase64Url("ab+/")).toBeNull();
    expect(deBase64Url("a")).toBeNull();
  });
});

describe("token del QR privado", () => {
  const token = armarToken({ venceMs: AHORA + VENCE_EMPAREJAR_MS, secreto: bytes(16), huella: bytes(16, 9) });

  it("lleva 128 bits al azar, el vencimiento y la huella de la PC", () => {
    expect(token).toMatch(/^[0-9a-z]{7}[A-Za-z0-9_-]{44}$/);
    const leido = leerToken(token);
    expect(leido?.venceMs).toBe(AHORA + VENCE_EMPAREJAR_MS);
    expect(leido?.huella).toBe(aBase64Url(bytes(16, 9)));
    expect(deBase64Url(token.slice(7, 29))).toHaveLength(16);
  });

  it("no acepta secretos más cortos", () => {
    expect(() => armarToken({ venceMs: AHORA, secreto: bytes(8), huella: bytes(16) })).toThrow();
  });

  it("vale hasta que vence, ni un milisegundo más", () => {
    expect(revisarToken(token, AHORA).ok).toBe(true);
    expect(revisarToken(token, AHORA + VENCE_EMPAREJAR_MS - 1).ok).toBe(true);
    expect(revisarToken(token, AHORA + VENCE_EMPAREJAR_MS)).toEqual({ ok: false, motivo: "vencido" });
  });

  it("rechaza lo que no tiene forma de token", () => {
    for (const malo of ["", null, undefined, "KQXTR", token.slice(1), `${token}a`, token.replace(/.$/, "+"), "../../etc/passwd"]) {
      expect(revisarToken(malo, AHORA)).toEqual({ ok: false, motivo: "formato" });
    }
  });
});

describe("emparejamiento: un solo celular, a tiempo", () => {
  const inicial = emparejamientoInicial(AHORA + VENCE_EMPAREJAR_MS);

  it("el primero que saluda se queda con el token", () => {
    const r = alSaludar(inicial, { par: "celu-a", ahora: AHORA + 1000 });
    expect(r.respuesta).toBe("bienvenida");
    expect(r.estado).toEqual({ fase: "tomado", par: "celu-a", aceptado: false });
  });

  it("un segundo celular con el mismo QR queda afuera", () => {
    const tomado = alSaludar(inicial, { par: "celu-a", ahora: AHORA }).estado;
    const r = alSaludar(tomado, { par: "celu-b", ahora: AHORA + 500 });
    expect(r.respuesta).toBe("usado");
    expect(r.estado).toBe(tomado);
  });

  it("el mismo celular puede volver a saludar aunque el QR ya haya vencido", () => {
    const tomado = alSaludar(inicial, { par: "celu-a", ahora: AHORA }).estado;
    expect(alSaludar(tomado, { par: "celu-a", ahora: AHORA + VENCE_EMPAREJAR_MS * 10 }).respuesta).toBe("bienvenida");
  });

  it("pasado el vencimiento nadie entra, tampoco después", () => {
    const tarde = alSaludar(inicial, { par: "celu-a", ahora: AHORA + VENCE_EMPAREJAR_MS });
    expect(tarde.respuesta).toBe("vencido");
    expect(alSaludar(tarde.estado, { par: "celu-a", ahora: AHORA }).respuesta).toBe("vencido");
  });

  it("vence solo si nadie lo tomó", () => {
    expect(alPasarElTiempo(inicial, AHORA + VENCE_EMPAREJAR_MS)).toEqual({ fase: "vencido" });
    const tomado = alSaludar(inicial, { par: "celu-a", ahora: AHORA }).estado;
    expect(alPasarElTiempo(tomado, AHORA + VENCE_EMPAREJAR_MS * 2)).toBe(tomado);
  });

  it("cerrado no acepta a nadie", () => {
    expect(alSaludar({ fase: "cerrado" }, { par: "celu-a", ahora: AHORA }).respuesta).toBe("cerrado");
  });
});

describe("presentación: cuenta y confirmación", () => {
  const tomado = alSaludar(emparejamientoInicial(AHORA + 1000), { par: "celu-a", ahora: AHORA }).estado;
  const base = { par: "celu-a", cuentaPc: null, cuentaCelular: null, pideConfirmar: false };

  it("sin cuentas, entra directo", () => {
    const r = alPresentarse(tomado, base);
    expect(r.respuesta).toBe("aceptar");
    expect(r.estado).toMatchObject({ fase: "tomado", aceptado: true });
  });

  it("con cuenta en los dos lados tiene que ser la misma", () => {
    expect(alPresentarse(tomado, { ...base, cuentaPc: "u1", cuentaCelular: "u1" }).respuesta).toBe("aceptar");
    const otra = alPresentarse(tomado, { ...base, cuentaPc: "u1", cuentaCelular: "u2" });
    expect(otra.respuesta).toBe("otra-cuenta");
    expect(otra.estado).toMatchObject({ aceptado: false });
  });

  it("con cuenta de un solo lado no se exige", () => {
    expect(mismaCuenta("u1", null)).toBe(true);
    expect(mismaCuenta(null, "u2")).toBe(true);
    expect(mismaCuenta("u1", "u2")).toBe(false);
  });

  it("en vivo espera a que el speaker confirme", () => {
    const r = alPresentarse(tomado, { ...base, pideConfirmar: true });
    expect(r.respuesta).toBe("confirmar");
    expect(r.estado).toMatchObject({ aceptado: false });
    const aceptado = alConfirmar(r.estado, true);
    expect(aceptado).toMatchObject({ fase: "tomado", aceptado: true });
    // Ya aceptado, una reconexión no vuelve a preguntar.
    expect(alPresentarse(aceptado, { ...base, pideConfirmar: true }).respuesta).toBe("aceptar");
    expect(alConfirmar(r.estado, false)).toEqual({ fase: "cerrado" });
  });

  it("otro celular no puede presentarse por el que tomó el token", () => {
    expect(alPresentarse(tomado, { ...base, par: "celu-b" }).respuesta).toBe("usado");
    expect(alPresentarse({ fase: "vencido" }, base).respuesta).toBe("vencido");
  });
});

describe("mensajes", () => {
  it("el cable solo acepta lo conocido", () => {
    const clave = "A".repeat(87);
    expect(CableCamara.safeParse({ t: "hola", clave }).success).toBe(true);
    expect(CableCamara.safeParse({ t: "hola", clave: "corta" }).success).toBe(false);
    expect(CableCamara.safeParse({ t: "oferta", sdp: "v=0" }).success).toBe(false);
    expect(CableCamara.safeParse({ t: "rechazo", para: clave, motivo: "porque sí" }).success).toBe(false);
  });
  it("una oferta sin sesión o gigante no pasa", () => {
    expect(MensajeCelular.safeParse({ tipo: "oferta", sesion: 1, gen: 1, sdp: "v=0" }).success).toBe(true);
    expect(MensajeCelular.safeParse({ tipo: "oferta", gen: 1, sdp: "v=0" }).success).toBe(false);
    expect(MensajeCelular.safeParse({ tipo: "oferta", sesion: 1, gen: 1, sdp: "x".repeat(70_000) }).success).toBe(false);
  });
  it("el orden de los sobres nunca retrocede", () => {
    expect(siguienteOrden(0, 1000)).toBe(1000);
    expect(siguienteOrden(1000, 1000)).toBe(1001);
    expect(siguienteOrden(5000, 1000)).toBe(5001);
  });
});

describe("máquina de la conexión", () => {
  const T = TIEMPOS_CONEXION;
  const correr = (eventos: EventoConexion[], desde: EstadoConexion = conexionInicial(0)) => {
    let estado = desde;
    const efectos: EfectoConexion[] = [];
    for (const ev of eventos) {
      const r = reducirConexion(estado, ev);
      estado = r.estado;
      efectos.push(...r.efectos);
    }
    return { estado, efectos };
  };
  const activa = () => correr([{ tipo: "emparejado", ahora: 0 }, { tipo: "ice", estado: "checking", ahora: 100 }, { tipo: "ice", estado: "connected", ahora: 600 }]).estado;

  it("empareja, conecta y queda activa", () => {
    expect(correr([{ tipo: "emparejado", ahora: 0 }]).estado.fase).toBe("conectando");
    expect(activa().fase).toBe("activa");
  });

  it("antes de emparejar, ICE no mueve nada", () => {
    expect(correr([{ tipo: "ice", estado: "connected", ahora: 5 }]).estado.fase).toBe("emparejando");
  });

  it("un corte breve que vuelve solo no molesta a nadie", () => {
    const r = correr([{ tipo: "ice", estado: "disconnected", ahora: 1000 }, { tipo: "tic", ahora: 2000 }, { tipo: "ice", estado: "connected", ahora: 2400 }, { tipo: "tic", ahora: 9000 }], activa());
    expect(r.estado.fase).toBe("activa");
    expect(r.efectos).toEqual([]);
  });

  it("si el corte dura, avisa «reintentando» y reinicia ICE", () => {
    const r = correr([{ tipo: "ice", estado: "disconnected", ahora: 1000 }, { tipo: "tic", ahora: 1000 + T.graciaMs }], activa());
    expect(r.estado.fase).toBe("reintentando");
    expect(r.efectos).toEqual(["reiniciar-ice"]);
    expect(textoConexion(r.estado.fase, "pc")).toBe("Se cortó, reintentando");
  });

  it("ICE fallido reintenta al instante", () => {
    const r = correr([{ tipo: "ice", estado: "failed", ahora: 1000 }], activa());
    expect(r.estado.fase).toBe("reintentando");
    expect(r.efectos).toEqual(["reiniciar-ice"]);
  });

  it("insiste: primero reinicia ICE, después rehace la conexión, y a los 9 s la da por caída", () => {
    let estado = correr([{ tipo: "ice", estado: "failed", ahora: 1000 }], activa()).estado;
    const efectos: EfectoConexion[] = [];
    for (let ahora = 2000; ahora <= 16000; ahora += 1000) {
      const r = reducirConexion(estado, { tipo: "tic", ahora });
      estado = r.estado;
      efectos.push(...r.efectos);
    }
    expect(efectos.filter((e) => e === "reiniciar-ice")).toHaveLength(T.reiniciosIce - 1);
    expect(efectos).toContain("rehacer");
    expect(efectos.filter((e) => e === "caida")).toHaveLength(1);
    expect(efectos.indexOf("caida")).toBeLessThan(efectos.lastIndexOf("rehacer"));
    expect(estado.fase).toBe("caida");
  });

  it("vuelve de una caída y lo avisa una sola vez", () => {
    const caida: EstadoConexion = { fase: "caida", sinVideoDesdeMs: 0, inestableDesdeMs: null, ultimoIntentoMs: 20000, intentos: 5 };
    const r = correr([{ tipo: "ice", estado: "connected", ahora: 21000 }, { tipo: "ice", estado: "completed", ahora: 21100 }], caida);
    expect(r.estado).toMatchObject({ fase: "activa", intentos: 0 });
    expect(r.efectos).toEqual(["vuelta"]);
  });

  it("si nunca llega a conectar también se da por caída", () => {
    const r = correr([{ tipo: "emparejado", ahora: 0 }, { tipo: "tic", ahora: T.caidaMs }]);
    expect(r.estado.fase).toBe("caida");
    expect(r.efectos).toContain("caida");
  });

  it("cerrada es final", () => {
    const r = correr([{ tipo: "cerrar" }, { tipo: "ice", estado: "connected", ahora: 9 }, { tipo: "tic", ahora: 99999 }], activa());
    expect(r.estado.fase).toBe("cerrada");
    expect(r.efectos).toEqual([]);
  });
});

describe("textos", () => {
  it("dice la resolución por el lado corto", () => {
    expect(etiquetaResolucion(1280, 720)).toBe("720p");
    expect(etiquetaResolucion(720, 1280)).toBe("720p");
    expect(etiquetaResolucion(0, 0)).toBeNull();
    expect(textoConexion("activa", "pc", "720p")).toBe("Cámara del celular activa · 720p");
    expect(textoConexion("conectando", "celular")).toBe("Conectando");
  });
});
