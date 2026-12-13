import { afterEach, describe, expect, it, vi } from "vitest";
import { armarToken, type EstadoEmparejamiento, type MensajeCelular, type MensajePc, type MotivoRechazo } from "@/core/dominio/camara";
import { bytesAlAzar, canalDeCamara, claveCompartida, exportarPar, huellaDe, importarPar, nuevoParDeClaves, sellar, abrir } from "@/lib/camara/cripto";
import { EnlaceAnfitrion, EnlaceCelular, type AbrirSenal, type Cuentas, type Senal } from "@/lib/camara/enlace";
import { FuenteCamara } from "@/lib/camara/fuente";
import { servidoresIce } from "@/server/ice";

/** Canal de mentira: todos los que abren el mismo nombre se escuchan entre sí (menos a sí mismos). */
function red() {
  const canales = new Map<string, Set<(m: unknown) => void>>();
  const trafico: { canal: string; mensaje: unknown }[] = [];
  const abrir: AbrirSenal = (canal, al) => {
    const oyentes = canales.get(canal) ?? new Set();
    canales.set(canal, oyentes);
    oyentes.add(al.mensaje);
    queueMicrotask(() => al.estado("conectada"));
    const senal: Senal = {
      enviar: (mensaje) => {
        trafico.push({ canal, mensaje });
        // Ida y vuelta por JSON, como en la red de verdad.
        for (const o of oyentes) if (o !== al.mensaje) queueMicrotask(() => o(JSON.parse(JSON.stringify(mensaje))));
      },
      cerrar: () => void oyentes.delete(al.mensaje),
    };
    return senal;
  };
  return { abrir, trafico, canales };
}

const quieto = (ms = 60) => new Promise((r) => setTimeout(r, ms));

function anfitrion(abrir: AbrirSenal, extra: Partial<Parameters<typeof EnlaceAnfitrion.crear>[0]> = {}) {
  const visto = { estados: [] as EstadoEmparejamiento[], aceptados: [] as string[], intentos: [] as MotivoRechazo[], mensajes: [] as MensajeCelular[], porConfirmar: [] as string[] };
  return EnlaceAnfitrion.crear({
    abrir,
    ...extra,
    al: {
      emparejamiento: (e) => visto.estados.push(e),
      porConfirmar: (d) => visto.porConfirmar.push(d),
      aceptado: (d) => visto.aceptados.push(d),
      intento: (m) => visto.intentos.push(m),
      mensaje: (m) => visto.mensajes.push(m),
      senal: () => {},
    },
  }).then((enlace) => ({ enlace, visto }));
}

function celular(abrir: AbrirSenal, token: string, extra: Partial<Parameters<typeof EnlaceCelular.crear>[0]> = {}) {
  const visto = { emparejado: 0, espera: 0, aceptado: [] as boolean[], rechazos: [] as MotivoRechazo[], mensajes: [] as MensajePc[] };
  return EnlaceCelular.crear({
    token,
    abrir,
    dispositivo: "Pixel 7",
    esperaMs: 400,
    ...extra,
    al: {
      emparejado: () => visto.emparejado++,
      espera: () => visto.espera++,
      aceptado: ({ audio }) => visto.aceptado.push(audio),
      rechazo: (m) => visto.rechazos.push(m),
      mensaje: (m) => visto.mensajes.push(m),
      senal: () => {},
    },
  }).then((enlace) => ({ enlace, visto }));
}

const abiertos: { cerrar: () => void }[] = [];
afterEach(() => {
  abiertos.splice(0).forEach((e) => e.cerrar());
  vi.useRealTimers();
});
const cuidar = <T extends { enlace: { cerrar: () => void } | null }>(x: T) => {
  if (x.enlace) abiertos.push(x.enlace);
  return x;
};

describe("emparejamiento de punta a punta (canal en memoria)", () => {
  it("la PC y el celular se emparejan y hablan sellado", async () => {
    const r = red();
    const pc = cuidar(await anfitrion(r.abrir));
    const cel = cuidar(await celular(r.abrir, pc.enlace.token));
    await quieto();
    expect(cel.visto.emparejado).toBe(1);
    expect(cel.visto.aceptado).toEqual([false]);
    expect(pc.visto.aceptados).toEqual(["Pixel 7"]);
    expect(pc.enlace.emparejamiento()).toMatchObject({ fase: "tomado", aceptado: true });

    cel.enlace!.enviar({ tipo: "oferta", sesion: 1, gen: 1, sdp: "v=0 secreto-del-celular" });
    pc.enlace.enviar({ tipo: "respuesta", sesion: 1, gen: 1, sdp: "v=0 secreto-de-la-pc" });
    await quieto();
    expect(pc.visto.mensajes).toEqual([{ tipo: "oferta", sesion: 1, gen: 1, sdp: "v=0 secreto-del-celular" }]);
    expect(cel.visto.mensajes).toEqual([{ tipo: "respuesta", sesion: 1, gen: 1, sdp: "v=0 secreto-de-la-pc" }]);
    // Por el canal no pasa nada legible: ni SDP ni direcciones.
    expect(JSON.stringify(r.trafico)).not.toContain("secreto-de");
    expect(r.trafico.every((t) => t.canal.startsWith("cam:"))).toBe(true);
  });

  it("el token es de un solo uso: el segundo celular recibe «usado»", async () => {
    const r = red();
    const pc = cuidar(await anfitrion(r.abrir));
    cuidar(await celular(r.abrir, pc.enlace.token));
    await quieto();
    const intruso = cuidar(await celular(r.abrir, pc.enlace.token, { dispositivo: "Otro" }));
    await quieto();
    expect(intruso.visto.rechazos).toEqual(["usado"]);
    expect(intruso.visto.emparejado).toBe(0);
    expect(pc.visto.intentos).toContain("usado");
    expect(pc.visto.aceptados).toEqual(["Pixel 7"]);
  });

  it("un token vencido no empareja: el celular lo sabe sin preguntar y la PC lo confirma", async () => {
    const r = red();
    let ahora = Date.now();
    const pc = cuidar(await anfitrion(r.abrir, { ahora: () => ahora, venceEnMs: 60_000 }));
    ahora += 61_000;
    const tarde = cuidar(await celular(r.abrir, pc.enlace.token, { ahora: () => ahora }));
    expect(tarde.enlace).toBeNull();
    expect(tarde.visto.rechazos).toEqual(["vencido"]);
    // Aunque un celular con el reloj atrasado insista, la PC (que manda) dice que venció.
    const atrasado = cuidar(await celular(r.abrir, pc.enlace.token, { ahora: () => ahora - 120_000 }));
    await quieto();
    expect(atrasado.visto.rechazos).toEqual(["vencido"]);
    expect(pc.visto.aceptados).toEqual([]);
  });

  it("un enlace sin forma de token ni siquiera abre el canal", async () => {
    const r = red();
    const malo = await celular(r.abrir, "no-es-un-token");
    expect(malo.enlace).toBeNull();
    expect(malo.visto.rechazos).toEqual(["formato"]);
    expect(r.canales.size).toBe(0);
  });

  it("el mismo celular vuelve a entrar después de una recarga (mismo par de claves)", async () => {
    const r = red();
    const pc = cuidar(await anfitrion(r.abrir));
    const par = await importarPar(await exportarPar(await nuevoParDeClaves()));
    const antes = cuidar(await celular(r.abrir, pc.enlace.token, { par: par! }));
    await quieto();
    antes.enlace!.cerrar();
    const despues = cuidar(await celular(r.abrir, pc.enlace.token, { par: par!, reconexion: true }));
    await quieto();
    expect(despues.visto.aceptado).toEqual([false]);
    expect(despues.visto.rechazos).toEqual([]);
  });

  it("quien vio el QR no puede hacerse pasar por la PC: el celular exige la huella del token", async () => {
    const r = red();
    const impostor = await nuevoParDeClaves();
    // Token legítimo (huella de otra PC que no está escuchando).
    const token = armarToken({ venceMs: Date.now() + 60_000, secreto: bytesAlAzar(16), huella: await huellaDe((await nuevoParDeClaves()).publica) });
    r.abrir(await canalDeCamara(token), {
      estado: () => {},
      mensaje: (m) => {
        const hola = m as { t: string; clave: string };
        if (hola.t === "hola") r.canales.get([...r.canales.keys()][0])!.forEach((o) => o({ t: "bienvenida", para: hola.clave, clave: impostor.publica }));
      },
    });
    const cel = cuidar(await celular(r.abrir, token));
    await quieto(600);
    expect(cel.visto.emparejado).toBe(0);
    expect(cel.visto.rechazos).toEqual(["sin-estudio"]);
  });

  it("un tercero con el QR no puede leer ni meter mensajes en una sesión emparejada", async () => {
    const r = red();
    const pc = cuidar(await anfitrion(r.abrir));
    const cel = cuidar(await celular(r.abrir, pc.enlace.token));
    await quieto();
    const canal = await canalDeCamara(pc.enlace.token);
    const espia = await nuevoParDeClaves();
    const visto: unknown[] = [];
    const senal = r.abrir(canal, { estado: () => {}, mensaje: (m) => visto.push(m) });
    // Con su propia clave contra la pública de la PC obtiene otra clave: no abre nada.
    const publicaPc = (r.trafico.find((t) => (t.mensaje as { t: string }).t === "bienvenida")!.mensaje as { clave: string }).clave;
    const claveEspia = (await claveCompartida(espia.privada, publicaPc, pc.enlace.token))!;
    pc.enlace.enviar({ tipo: "audio", activo: true });
    await quieto();
    const sobre = visto.find((m) => (m as { t: string }).t === "s") as { iv: string; c: string };
    expect(await abrir(claveEspia, "pc", sobre.iv, sobre.c)).toBeNull();
    // Y lo que inyecta (sellado con su clave, o repitiendo un sobre viejo) se descarta.
    const falso = await sellar(claveEspia, "cel", { n: Date.now() + 10_000, m: { tipo: "oferta", sesion: 9, gen: 9, sdp: "v=0 falso" } });
    senal.enviar({ t: "s", de: "cel", ...falso });
    cel.enlace!.enviar({ tipo: "chau" });
    await quieto();
    const repetido = r.trafico.filter((t) => (t.mensaje as { de?: string }).de === "cel").at(-1)!.mensaje;
    senal.enviar(repetido);
    await quieto();
    expect(pc.visto.mensajes).toEqual([{ tipo: "chau" }]);
  });

  it("con cuenta en los dos lados, otra cuenta no entra", async () => {
    const r = red();
    const cuentas = (id: string | null): Cuentas => ({ propia: async () => id, prueba: async () => (id ? `jwt-${id}` : null), verificar: async (p) => p.replace("jwt-", "") });
    const pc = cuidar(await anfitrion(r.abrir, { cuentas: cuentas("facu") }));
    const cel = cuidar(await celular(r.abrir, pc.enlace.token, { cuentas: cuentas("otro") }));
    await quieto();
    expect(cel.visto.rechazos).toEqual(["otra-cuenta"]);
    expect(pc.visto.aceptados).toEqual([]);

    const pc2 = cuidar(await anfitrion(r.abrir, { cuentas: cuentas("facu") }));
    const cel2 = cuidar(await celular(r.abrir, pc2.enlace.token, { cuentas: cuentas("facu") }));
    await quieto();
    expect(cel2.visto.aceptado).toEqual([false]);
  });

  it("en vivo el speaker confirma antes de que entre el celular", async () => {
    const r = red();
    const pc = cuidar(await anfitrion(r.abrir, { pideConfirmar: () => true, quiereAudio: () => true }));
    const cel = cuidar(await celular(r.abrir, pc.enlace.token));
    await quieto();
    expect(pc.visto.porConfirmar).toEqual(["Pixel 7"]);
    expect(cel.visto.espera).toBe(1);
    expect(cel.visto.aceptado).toEqual([]);
    cel.enlace!.enviar({ tipo: "oferta", sesion: 1, gen: 1, sdp: "v=0" });
    await quieto();
    expect(pc.visto.mensajes).toEqual([]);
    pc.enlace.confirmar(true);
    await quieto();
    expect(cel.visto.aceptado).toEqual([true]);
  });

  it("si la PC no contesta, el celular lo dice", async () => {
    const r = red();
    const token = armarToken({ venceMs: Date.now() + 60_000, secreto: bytesAlAzar(16), huella: bytesAlAzar(16) });
    const cel = cuidar(await celular(r.abrir, token, { esperaMs: 80 }));
    await quieto(200);
    expect(cel.visto.rechazos).toEqual(["sin-estudio"]);
  });

  it("cada token habla por su propio canal, imposible de adivinar sin el token", async () => {
    const a = await canalDeCamara("a".repeat(51));
    const b = await canalDeCamara("b".repeat(51));
    expect(a).toMatch(/^cam:[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });
});

describe("fuente de cámara (local | celular)", () => {
  type Pista = { kind: string; readyState: string; id: string };
  const pista = (kind: string, id: string): Pista => ({ kind, id, readyState: "live" });
  const flujo = (...pistas: Pista[]) => ({ pistas, getVideoTracks: () => pistas.filter((p) => p.kind === "video"), getAudioTracks: () => pistas.filter((p) => p.kind === "audio") });
  const armar = () => {
    const fuente = new FuenteCamara<ReturnType<typeof flujo>>((pistas) => flujo(...(pistas as Pista[])));
    const cambios: { ids: string[]; origen: string; audio: string; cambioVideo: boolean; cambioAudio: boolean }[] = [];
    fuente.suscribir((c) => cambios.push({ ids: c.stream?.pistas.map((p) => p.id) ?? [], origen: c.origen, audio: c.audio, cambioVideo: c.cambioVideo, cambioAudio: c.cambioAudio }));
    return { fuente, cambios };
  };
  const pcLocal = flujo(pista("video", "cam-pc"), pista("audio", "mic-pc"));

  it("arranca con la cámara y el micrófono de la PC", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    expect(cambios).toEqual([{ ids: ["cam-pc", "mic-pc"], origen: "local", audio: "local", cambioVideo: true, cambioAudio: true }]);
  });

  it("al conectar el celular cambia el video y deja el micrófono de la PC", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    fuente.ponerCelular(flujo(pista("video", "cam-cel"), pista("audio", "mic-cel")));
    expect(cambios.at(-1)).toEqual({ ids: ["cam-cel", "mic-pc"], origen: "celular", audio: "local", cambioVideo: true, cambioAudio: false });
  });

  it("el micrófono del celular se usa solo si se elige", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    fuente.ponerCelular(flujo(pista("video", "cam-cel"), pista("audio", "mic-cel")));
    fuente.usarAudioCelular(true);
    expect(cambios.at(-1)).toEqual({ ids: ["cam-cel", "mic-cel"], origen: "celular", audio: "celular", cambioVideo: false, cambioAudio: true });
  });

  it("si el celular se cae vuelve a la PC, video y audio", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    fuente.usarAudioCelular(true);
    fuente.ponerCelular(flujo(pista("video", "cam-cel"), pista("audio", "mic-cel")));
    fuente.ponerCelular(null);
    expect(cambios.at(-1)).toEqual({ ids: ["cam-pc", "mic-pc"], origen: "local", audio: "local", cambioVideo: true, cambioAudio: true });
    expect(fuente.origen()).toBe("local");
  });

  it("cambio en caliente: el speaker elige la PC con el celular todavía conectado, y vuelve", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    fuente.ponerCelular(flujo(pista("video", "cam-cel")));
    fuente.preferir("local");
    expect(cambios.at(-1)?.ids).toEqual(["cam-pc", "mic-pc"]);
    expect(fuente.hayCelular()).toBe(true);
    fuente.preferir("celular");
    expect(cambios.at(-1)?.ids).toEqual(["cam-cel", "mic-pc"]);
  });

  it("no avisa si nada cambió", () => {
    const { fuente, cambios } = armar();
    fuente.ponerLocal(pcLocal);
    fuente.preferir("celular");
    fuente.usarAudioCelular(true);
    fuente.ponerCelular(null);
    expect(cambios).toHaveLength(1);
  });

  it("una pista terminada no cuenta como cámara", () => {
    const { fuente } = armar();
    fuente.ponerLocal(pcLocal);
    const muerta = pista("video", "cam-cel");
    muerta.readyState = "ended";
    fuente.ponerCelular(flujo(muerta));
    expect(fuente.origen()).toBe("local");
  });
});

describe("servidores ICE", () => {
  it("sin configuración: solo el STUN público", () => {
    expect(servidoresIce({}, 0)).toEqual([{ urls: "stun:stun.l.google.com:19302" }]);
  });
  it("TURN con secreto compartido entrega credenciales efímeras", () => {
    const [, turn] = servidoresIce({ NEXT_PUBLIC_TURN_URL: "turn:turn.ejemplo.com:3478, turns:turn.ejemplo.com:5349", TURN_SECRET: "secreto" }, 1_000_000_000_000);
    expect(turn.urls).toEqual(["turn:turn.ejemplo.com:3478", "turns:turn.ejemplo.com:5349"]);
    expect(turn.username).toBe("1000003600:liveguide");
    expect(turn.credential).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(turn.credential).not.toContain("secreto");
  });
  it("TURN con usuario y clave fijos", () => {
    expect(servidoresIce({ NEXT_PUBLIC_TURN_URL: "turn:t.ejemplo.com", TURN_USERNAME: "u", TURN_CREDENTIAL: "c" }, 0)[1]).toEqual({ urls: ["turn:t.ejemplo.com"], username: "u", credential: "c" });
  });
  it("TURN sin credenciales o con URL rara no se entrega", () => {
    expect(servidoresIce({ NEXT_PUBLIC_TURN_URL: "turn:t.ejemplo.com" }, 0)).toHaveLength(1);
    expect(servidoresIce({ NEXT_PUBLIC_TURN_URL: "https://t.ejemplo.com", TURN_SECRET: "s" }, 0)).toHaveLength(1);
  });
});
