import { describe, expect, it } from "vitest";
import {
  esAlucinacion,
  escuchaInicial,
  LIMITE_SIN_TEXTO_MS,
  motorActivo,
  ordenDeMotores,
  reducirEscucha,
  saludDe,
  SILENCIO_SIN_VOZ_MS,
  textoLatencia,
  vistaEscucha,
  vozEnPreparacion,
  type EstadoEscucha,
  type MotorVoz,
} from "./escucha";

/** Simula al speaker hablando: muestras del medidor cada 100 ms con voz. */
function hablar(e: EstadoEscucha, desde: number, ms: number, nivel = 0.4) {
  let estado = e;
  const cambios: MotorVoz[] = [];
  for (let t = desde; t <= desde + ms; t += 100) {
    const r = reducirEscucha(estado, { tipo: "nivel", nivel, ahora: t });
    estado = r.estado;
    if (r.cambiarA) cambios.push(r.cambiarA);
  }
  return { estado, cambios, fin: desde + ms };
}

describe("orden de motores por plataforma", () => {
  it("en celular va primero el servidor: el navegador pierde el micrófono contra la grabación", () => {
    expect(ordenDeMotores({ movil: true, reconocimiento: true, servidor: true })).toEqual(["servidor", "navegador"]);
  });
  it("en escritorio con Chrome va primero el navegador, con el servidor de respaldo", () => {
    expect(ordenDeMotores({ movil: false, reconocimiento: true, servidor: true })).toEqual(["navegador", "servidor"]);
  });
  it("Safari y Firefox (sin reconocimiento) transcriben por servidor", () => {
    expect(ordenDeMotores({ movil: false, reconocimiento: false, servidor: true })).toEqual(["servidor"]);
  });
  it("sin clave en el servidor queda solo el navegador, y sin nada lo dice", () => {
    expect(ordenDeMotores({ movil: true, reconocimiento: true, servidor: false })).toEqual(["navegador"]);
    const e = escuchaInicial(ordenDeMotores({ movil: true, reconocimiento: false, servidor: false }), 0);
    expect(motorActivo(e)).toBeNull();
    expect(vistaEscucha(e, 100)).toMatchObject({ salud: "sin-transcripcion", tono: "aviso" });
  });
});

describe("vigía: hay voz pero el motor no devuelve texto", () => {
  it("el caso de Android: el navegador se queda mudo y a los 4 s de voz se pasa al servidor", () => {
    const e0 = escuchaInicial(["navegador", "servidor"], 0);
    const antes = hablar(e0, 0, LIMITE_SIN_TEXTO_MS.navegador - 200);
    expect(antes.cambios).toEqual([]);
    const { estado, cambios } = hablar(antes.estado, antes.fin, 600);
    expect(cambios).toEqual(["servidor"]);
    expect(motorActivo(estado)).toBe("servidor");
    expect(estado.respaldo).toBe(true);
    expect(vistaEscucha(estado, antes.fin + 600).detalle).toBe("Usando transcripción del servidor");
  });

  it("si el texto llega, no cambia nunca de motor", () => {
    let e = escuchaInicial(["navegador", "servidor"], 0);
    const cambios: MotorVoz[] = [];
    for (let t = 0; t < 60000; t += 3000) {
      const h = hablar(e, t, 2900);
      cambios.push(...h.cambios);
      e = reducirEscucha(h.estado, { tipo: "texto", ahora: t + 2950 }).estado;
    }
    expect(cambios).toEqual([]);
    expect(motorActivo(e)).toBe("navegador");
    expect(e.respaldo).toBe(false);
  });

  it("el silencio no cuenta: callarse medio minuto no tumba el motor", () => {
    const e0 = escuchaInicial(["navegador", "servidor"], 0);
    const { cambios, estado } = hablar(e0, 0, 30000, 0.01);
    expect(cambios).toEqual([]);
    expect(estado.vozSinTextoMs).toBe(0);
  });

  it("una pestaña dormida no suma minutos de voz de golpe", () => {
    let e = escuchaInicial(["navegador", "servidor"], 0);
    e = reducirEscucha(e, { tipo: "nivel", nivel: 0.5, ahora: 0 }).estado;
    const r = reducirEscucha(e, { tipo: "nivel", nivel: 0.5, ahora: 60000 });
    expect(r.cambiarA).toBeNull();
    expect(r.estado.vozSinTextoMs).toBeLessThanOrEqual(300);
  });

  it("el último motor no se apaga por falta de texto: avisa y se recupera si vuelve", () => {
    const e0 = escuchaInicial(["servidor"], 0);
    const h = hablar(e0, 0, LIMITE_SIN_TEXTO_MS.servidor + 500);
    expect(h.cambios).toEqual([]);
    expect(motorActivo(h.estado)).toBe("servidor");
    expect(saludDe(h.estado, h.fin + 3000)).toBe("sin-transcripcion");
    const e = reducirEscucha(h.estado, { tipo: "texto", ahora: h.fin + 3100 }).estado;
    expect(saludDe(e, h.fin + 3200)).toBe("te-escucho");
  });
});

describe("fallas explícitas del motor", () => {
  it("permiso denegado en el navegador: pasa al servidor al instante", () => {
    const e0 = escuchaInicial(["navegador", "servidor"], 0);
    const r = reducirEscucha(e0, { tipo: "falla", motor: "navegador", motivo: "not-allowed", ahora: 500 });
    expect(r.cambiarA).toBe("servidor");
    expect(r.estado).toMatchObject({ respaldo: true, motivo: "not-allowed", inicioMs: 500 });
  });

  it("en celular, si el servidor falla, prueba el navegador; si falla también, lo dice con el motivo", () => {
    const e0 = escuchaInicial(["servidor", "navegador"], 0);
    const r1 = reducirEscucha(e0, { tipo: "falla", motor: "servidor", motivo: "Este estudio pide llave", ahora: 1000 });
    expect(r1.cambiarA).toBe("navegador");
    const r2 = reducirEscucha(r1.estado, { tipo: "falla", motor: "navegador", motivo: "audio-capture", ahora: 2000 });
    expect(r2.cambiarA).toBeNull();
    expect(motorActivo(r2.estado)).toBeNull();
    expect(vistaEscucha(r2.estado, 2100)).toMatchObject({ salud: "sin-transcripcion", titulo: "Sin subtítulos", detalle: "audio-capture" });
  });

  it("ignora la falla tardía de un motor que ya no es el activo", () => {
    const e0 = escuchaInicial(["navegador", "servidor"], 0);
    const r1 = reducirEscucha(e0, { tipo: "falla", motor: "navegador", motivo: "network", ahora: 100 });
    const r2 = reducirEscucha(r1.estado, { tipo: "falla", motor: "navegador", motivo: "network", ahora: 200 });
    expect(r2.cambiarA).toBeNull();
    expect(r2.estado).toBe(r1.estado);
  });
});

describe("lo que se le dice al speaker", () => {
  it("«Te escucho» mientras hay voz y un rato después; «Escuchando» en la pausa", () => {
    const h = hablar(escuchaInicial(["servidor"], 0), 0, 1000);
    expect(vistaEscucha(h.estado, 1100)).toMatchObject({ titulo: "Te escucho", detalle: "Transcripción por servidor", tono: "ok" });
    const callado = hablar(h.estado, 1100, 4000, 0);
    expect(vistaEscucha(callado.estado, 5100).titulo).toBe("Escuchando");
  });

  it("«No llega tu voz» si el medidor corre y no hay voz en 10 s", () => {
    const h = hablar(escuchaInicial(["navegador"], 0), 0, SILENCIO_SIN_VOZ_MS + 500, 0);
    expect(vistaEscucha(h.estado, h.fin)).toMatchObject({ salud: "sin-voz", titulo: "No llega tu voz", tono: "aviso" });
    // Y se va en cuanto vuelve la voz.
    const vuelve = hablar(h.estado, h.fin, 300);
    expect(vistaEscucha(vuelve.estado, vuelve.fin).salud).toBe("te-escucho");
  });

  it("si el medidor no corre (audio suspendido) no acusa falta de voz", () => {
    const e = escuchaInicial(["navegador"], 0);
    expect(saludDe(e, 500)).toBe("iniciando");
    expect(saludDe(e, 60000)).toBe("escuchando");
  });

  it("el texto manda sobre el medidor: si llegan frases, te escucha aunque el nivel sea bajo", () => {
    const h = hablar(escuchaInicial(["navegador"], 0), 0, SILENCIO_SIN_VOZ_MS + 500, 0.02);
    const e = reducirEscucha(h.estado, { tipo: "texto", ahora: h.fin }).estado;
    expect(saludDe(e, h.fin + 100)).toBe("te-escucho");
  });
});

describe("alucinaciones de Whisper sobre silencio", () => {
  it("descarta los rellenos conocidos", () => {
    for (const t of [
      "Subtítulos realizados por la comunidad de Amara.org",
      "Subtítulos por la comunidad de Amara.org",
      "¡Gracias por ver el video!",
      "Gracias.",
      "Suscríbete al canal",
      " ... ",
      "",
    ]) {
      expect(esAlucinacion(t), t).toBe(true);
    }
  });
  it("no toca frases reales, aunque agradezcan", () => {
    for (const t of ["Gracias por venir a Ship BA, hoy vamos a hablar de puentes.", "El corazón bombea cinco litros por minuto.", "Suscribirse cuesta diez dólares."]) {
      expect(esAlucinacion(t), t).toBe(false);
    }
  });
});

describe("ElevenLabs en vivo como primer motor", () => {
  it("con clave va primero en celular y en escritorio; después cada plataforma con su respaldo", () => {
    expect(ordenDeMotores({ movil: true, reconocimiento: true, servidor: true, tiempoReal: true })).toEqual(["elevenlabs", "servidor", "navegador"]);
    expect(ordenDeMotores({ movil: false, reconocimiento: true, servidor: true, tiempoReal: true })).toEqual(["elevenlabs", "navegador", "servidor"]);
    expect(ordenDeMotores({ movil: false, reconocimiento: false, servidor: true, tiempoReal: true })).toEqual(["elevenlabs", "servidor"]);
    expect(ordenDeMotores({ movil: false, reconocimiento: true, servidor: true, tiempoReal: false })).toEqual(["navegador", "servidor"]);
  });

  it("si ElevenLabs falla, el celular pasa al servidor por tramos y la pantalla dice por qué", () => {
    const e0 = escuchaInicial(["elevenlabs", "servidor", "navegador"], 0);
    const r = reducirEscucha(e0, { tipo: "falla", motor: "elevenlabs", motivo: "ElevenLabs: se terminó la cuota", ahora: 1000 });
    expect(r.cambiarA).toBe("servidor");
    const h = hablar(r.estado, 1000, 600);
    const t = reducirEscucha(h.estado, { tipo: "texto", ahora: h.fin }).estado;
    expect(vistaEscucha(t, h.fin + 100)).toMatchObject({
      titulo: "Te escucho",
      motor: "servidor",
      detalle: "ElevenLabs en vivo se cortó: usando transcripción del servidor",
    });
  });

  it("si hay voz y ElevenLabs no devuelve texto en 9 s, el vigía lo da por caído", () => {
    const h = hablar(escuchaInicial(["elevenlabs", "navegador", "servidor"], 0), 0, LIMITE_SIN_TEXTO_MS.elevenlabs - 400);
    expect(h.cambios).toEqual([]);
    const sigue = hablar(h.estado, h.fin, 600);
    expect(sigue.cambios).toEqual(["navegador"]);
    expect(sigue.estado.motivo).toBe("ElevenLabs en vivo no devolvió texto.");
  });

  it("muestra la latencia del motor activo y la olvida al cambiar de motor", () => {
    const e0 = escuchaInicial(["elevenlabs", "servidor"], 0);
    const conTexto = reducirEscucha(e0, { tipo: "texto", ahora: 100 }).estado;
    const e1 = reducirEscucha(conTexto, { tipo: "latencia", motor: "elevenlabs", latencia: { parcialMs: 420, finalMs: 880 } }).estado;
    expect(vistaEscucha(e1, 200)).toMatchObject({
      detalle: "ElevenLabs en vivo · parcial 0,4 s · final 0,9 s",
      latencia: { parcialMs: 420, finalMs: 880 },
    });
    // Una latencia tardía de otro motor no pisa nada.
    expect(reducirEscucha(e1, { tipo: "latencia", motor: "servidor", latencia: { parcialMs: 1, finalMs: 1 } }).estado).toBe(e1);
    const caido = reducirEscucha(e1, { tipo: "falla", motor: "elevenlabs", motivo: "x", ahora: 300 }).estado;
    expect(caido.latencia).toBeNull();
    expect(textoLatencia(null)).toBeNull();
  });
});

describe("preparación: salir en vivo no depende del motor de voz", () => {
  const sinNada = { movil: false, reconocimiento: false, servidor: false, tiempoReal: false };
  it("con cámara y sin ningún motor de voz se puede salir igual y dice qué falta", () => {
    const v = vozEnPreparacion({ conCamara: true, ...sinNada });
    expect(v).toMatchObject({ motor: null, puedeSalir: true });
    expect(v.falta).toMatch(/Sin subtítulos/);
    expect(vozEnPreparacion({ conCamara: true, ...sinNada, movil: true }).falta).toMatch(/clave de transcripción/);
  });
  it("sin clave de ElevenLabs ni token, con reconocimiento del navegador: sale con el navegador", () => {
    expect(vozEnPreparacion({ conCamara: true, movil: false, reconocimiento: true, servidor: false, tiempoReal: false })).toEqual({
      motor: "navegador",
      puedeSalir: true,
      falta: null,
    });
  });
  it("si /api/proveedores no contestó todavía (tiempoReal indefinido) no bloquea", () => {
    expect(vozEnPreparacion({ conCamara: true, movil: true, reconocimiento: false, servidor: true }).motor).toBe("servidor");
  });
  it("con ElevenLabs en vivo, ese es el motor que se muestra", () => {
    expect(vozEnPreparacion({ conCamara: true, movil: false, reconocimiento: true, servidor: true, tiempoReal: true }).motor).toBe("elevenlabs");
  });
  it("sin cámara no se sale, haya o no motor", () => {
    expect(vozEnPreparacion({ conCamara: false, movil: false, reconocimiento: true, servidor: true, tiempoReal: true }).puedeSalir).toBe(false);
  });
});
