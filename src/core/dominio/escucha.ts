/**
 * Escucha del speaker: qué motor transcribe la voz, cuándo se lo da por caído y qué se le
 * dice a quien habla. Reglas puras: el tiempo llega como `ahora` y los cambios de motor
 * salen como dato (`cambiarA`), los ejecuta `src/lib/escucha.ts`.
 *
 * Por qué existe: en Android, el reconocimiento de voz de Chrome no recibe audio mientras la
 * página tiene el micrófono abierto con getUserMedia (cámara + micrófono para el reel). No
 * da error: contesta «no-speech» y se queda mudo. El speaker hablaba y no pasaba nada.
 * Acá se decide por dónde escuchar en cada plataforma y se vigila que el texto llegue.
 */

/**
 * - elevenlabs: ElevenLabs Scribe v2 Realtime por WebSocket (parciales en vivo, palabras con tiempos).
 * - navegador: reconocimiento de voz de Chrome/Edge (Web Speech).
 * - servidor: tramos de pocos segundos a /api/transcribir/vivo.
 */
export type MotorVoz = "elevenlabs" | "navegador" | "servidor";
export type SaludVoz = "iniciando" | "escuchando" | "te-escucho" | "sin-voz" | "sin-transcripcion";

/** Nivel del medidor (0–1) a partir del cual se considera que hay voz. */
export const UMBRAL_VOZ = 0.08;
/** Voz acumulada sin que el motor devuelva texto antes de darlo por caído. */
export const LIMITE_SIN_TEXTO_MS: Record<MotorVoz, number> = {
  // Scribe empieza a procesar con 2 s de audio y manda parciales enseguida; se le da margen
  // para una reconexión con token nuevo antes de pasar al siguiente motor.
  elevenlabs: 9000,
  // Chrome manda parciales en menos de medio segundo.
  navegador: 4000,
  // Por servidor el texto llega por tramos (hasta 5 s de audio + la ida y vuelta).
  servidor: 14000,
};
/** Sin nivel de voz durante este tiempo: el micrófono no está trayendo nada. */
export const SILENCIO_SIN_VOZ_MS = 10000;
/** Cuánto dura «Te escucho» después de la última voz o el último texto. */
const FRESCO_MS = 1800;
/** Entre dos muestras del medidor se cuenta como mucho esto (pestaña dormida, cuadros perdidos). */
const PASO_MAX_MS = 300;

export type EstadoEscucha = {
  /** Motores todavía disponibles, en orden de preferencia. El primero es el activo. */
  motores: MotorVoz[];
  /** Se cambió de motor porque el preferido falló. */
  respaldo: boolean;
  /** Por qué se cambió de motor o por qué no hay transcripción. */
  motivo: string | null;
  /** El motor activo falló y no queda otro. */
  caido: boolean;
  inicioMs: number;
  ultimaMuestraMs: number | null;
  ultimaVozMs: number | null;
  ultimoTextoMs: number | null;
  /** Milisegundos de voz desde el último texto del motor activo. */
  vozSinTextoMs: number;
  /** Motor que se cayó por última vez (para decir qué pasó al usar el respaldo). */
  cayo: MotorVoz | null;
  /** Latencias del motor activo, si las mide (ElevenLabs en vivo). */
  latencia: LatenciaVoz | null;
};

/**
 * - parcialMs: desde que empezó a sonar la primera palabra de una frase hasta que se vio el primer parcial.
 * - finalMs: desde que terminó la última palabra hasta que llegó la frase cerrada.
 */
export type LatenciaVoz = { parcialMs: number | null; finalMs: number | null };

export type EventoEscucha =
  | { tipo: "nivel"; nivel: number; ahora: number }
  | { tipo: "texto"; ahora: number }
  | { tipo: "falla"; motor: MotorVoz; motivo: string; ahora: number }
  | { tipo: "latencia"; motor: MotorVoz; latencia: LatenciaVoz };

export type PasoEscucha = { estado: EstadoEscucha; cambiarA: MotorVoz | null };

/**
 * Orden de motores según la plataforma.
 * - Con ElevenLabs en vivo (`tiempoReal`: hay clave en el servidor), va primero en todos lados:
 *   usa la misma pista de audio que graba el reel (no compite por el micrófono), manda parciales
 *   en vivo y palabras con tiempos.
 * - Celular (Android, iPhone): después, el servidor por tramos. El reconocimiento del navegador
 *   compite por el micrófono con la grabación del reel y pierde; queda de último recurso.
 * - Escritorio con reconocimiento (Chrome, Edge): después, el navegador (parciales al instante,
 *   gratis y por otra red que ElevenLabs), y el servidor de último.
 * - Sin reconocimiento (Safari, Firefox): ElevenLabs y el servidor.
 */
export function ordenDeMotores(p: { movil: boolean; reconocimiento: boolean; servidor: boolean; tiempoReal?: boolean }): MotorVoz[] {
  const orden: MotorVoz[] = p.movil ? ["elevenlabs", "servidor", "navegador"] : ["elevenlabs", "navegador", "servidor"];
  return orden.filter((m) => (m === "elevenlabs" ? Boolean(p.tiempoReal) : m === "navegador" ? p.reconocimiento : p.servidor));
}

export type VozEnPreparacion = {
  /** Motor con el que arranca la escucha, o null si en este equipo no hay ninguno. */
  motor: MotorVoz | null;
  /**
   * Siempre que haya cámara y micrófono se puede salir en vivo: la voz es una capacidad, no
   * una condición. Sin motor la charla sale igual (cámara, reels, público y slides a mano)
   * y la preparación dice qué falta, en vez de dejar el botón muerto.
   */
  puedeSalir: boolean;
  /** Qué falta para tener subtítulos y slides por voz (null si hay motor). Una línea, honesta. */
  falta: string | null;
};

/** Qué le dice la preparación al speaker sobre la voz y si puede salir en vivo. */
export function vozEnPreparacion(p: {
  conCamara: boolean;
  movil: boolean;
  reconocimiento: boolean;
  servidor: boolean;
  tiempoReal?: boolean;
}): VozEnPreparacion {
  const motor = ordenDeMotores(p)[0] ?? null;
  const falta = motor
    ? null
    : p.movil
      ? "Sin subtítulos: el servidor no tiene clave de transcripción y este navegador no transcribe."
      : "Sin subtítulos: este navegador no transcribe y el servidor no tiene clave. Abrí en Chrome o configurá ElevenLabs.";
  return { motor, puedeSalir: p.conCamara, falta };
}

export function escuchaInicial(motores: MotorVoz[], ahora: number): EstadoEscucha {
  return {
    motores,
    respaldo: false,
    motivo: motores.length ? null : "Este navegador no puede transcribir y el servidor no tiene clave de transcripción.",
    caido: motores.length === 0,
    inicioMs: ahora,
    ultimaMuestraMs: null,
    ultimaVozMs: null,
    ultimoTextoMs: null,
    vozSinTextoMs: 0,
    cayo: null,
    latencia: null,
  };
}

export const motorActivo = (e: EstadoEscucha): MotorVoz | null => (e.caido ? null : (e.motores[0] ?? null));

/** El motor activo falló: pasa al siguiente, o queda sin transcripción si no hay más. */
function caer(e: EstadoEscucha, motivo: string, ahora: number): PasoEscucha {
  const resto = e.motores.slice(1);
  const cayo = e.motores[0] ?? null;
  if (!resto.length) return { estado: { ...e, caido: true, motivo, vozSinTextoMs: 0, cayo, latencia: null }, cambiarA: null };
  return {
    estado: { ...e, motores: resto, respaldo: true, motivo, inicioMs: ahora, vozSinTextoMs: 0, ultimoTextoMs: null, cayo, latencia: null },
    cambiarA: resto[0],
  };
}

export function reducirEscucha(e: EstadoEscucha, ev: EventoEscucha): PasoEscucha {
  switch (ev.tipo) {
    case "nivel": {
      const hayVoz = ev.nivel >= UMBRAL_VOZ;
      const paso = e.ultimaMuestraMs == null ? 0 : Math.min(PASO_MAX_MS, Math.max(0, ev.ahora - e.ultimaMuestraMs));
      const estado: EstadoEscucha = {
        ...e,
        ultimaMuestraMs: ev.ahora,
        ultimaVozMs: hayVoz ? ev.ahora : e.ultimaVozMs,
        vozSinTextoMs: hayVoz && !e.caido ? e.vozSinTextoMs + paso : e.vozSinTextoMs,
      };
      const motor = motorActivo(estado);
      if (!motor || estado.vozSinTextoMs < LIMITE_SIN_TEXTO_MS[motor]) return { estado, cambiarA: null };
      // Hay voz y el motor no devuelve nada. Si es el último, no se lo apaga: puede ser ruido
      // de la sala; se avisa y, si después llega texto, se recupera solo.
      if (estado.motores.length === 1) return { estado, cambiarA: null };
      return caer(estado, SIN_TEXTO[motor], ev.ahora);
    }
    case "texto":
      return { estado: { ...e, caido: false, ultimoTextoMs: ev.ahora, vozSinTextoMs: 0 }, cambiarA: null };
    case "falla":
      // Fallas de un motor que ya no es el activo (respuestas tardías) no cuentan.
      if (ev.motor !== motorActivo(e)) return { estado: e, cambiarA: null };
      return caer(e, ev.motivo, ev.ahora);
    case "latencia":
      if (ev.motor !== motorActivo(e)) return { estado: e, cambiarA: null };
      return { estado: { ...e, latencia: ev.latencia }, cambiarA: null };
  }
}

const SIN_TEXTO: Record<MotorVoz, string> = {
  elevenlabs: "ElevenLabs en vivo no devolvió texto.",
  navegador: "El reconocimiento del navegador no recibe tu voz.",
  servidor: "El servidor no devolvió texto.",
};

const NOMBRE_MOTOR: Record<MotorVoz, string> = {
  elevenlabs: "ElevenLabs en vivo",
  navegador: "el reconocimiento del navegador",
  servidor: "transcripción del servidor",
};

/** «0,6 s» */
const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

/** «parcial 0,4 s · final 0,9 s», o null si todavía no hay medidas. */
export function textoLatencia(l: LatenciaVoz | null): string | null {
  if (!l) return null;
  const partes = [l.parcialMs != null ? `parcial ${segundos(l.parcialMs)}` : null, l.finalMs != null ? `final ${segundos(l.finalMs)}` : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

/** Por dónde se transcribe, en una línea (null si no hace falta decirlo). */
function viaDe(e: EstadoEscucha, motor: MotorVoz | null): string | null {
  if (!motor) return null;
  if (motor === "elevenlabs") {
    const l = textoLatencia(e.latencia);
    return l ? `ElevenLabs en vivo · ${l}` : "ElevenLabs en vivo";
  }
  // Si se cayó ElevenLabs, se dice: el speaker tiene que saber por qué cambió el ritmo de los subtítulos.
  if (e.respaldo && e.cayo === "elevenlabs") return `ElevenLabs en vivo se cortó: usando ${NOMBRE_MOTOR[motor]}`;
  if (motor === "servidor") return e.respaldo ? "Usando transcripción del servidor" : "Transcripción por servidor";
  return null;
}

export function saludDe(e: EstadoEscucha, ahora: number): SaludVoz {
  const motor = motorActivo(e);
  if (!motor) return "sin-transcripcion";
  const reciente = (t: number | null) => t != null && ahora - t <= FRESCO_MS;
  if (reciente(e.ultimoTextoMs)) return "te-escucho";
  if (e.vozSinTextoMs >= LIMITE_SIN_TEXTO_MS[motor]) return "sin-transcripcion";
  if (reciente(e.ultimaVozMs)) return "te-escucho";
  // El medidor no corre (contexto de audio suspendido): no se puede afirmar que no hay voz.
  if (e.ultimaMuestraMs == null) return ahora - e.inicioMs < 1500 ? "iniciando" : "escuchando";
  const desdeVoz = ahora - (e.ultimaVozMs ?? e.inicioMs);
  if (desdeVoz >= SILENCIO_SIN_VOZ_MS && !reciente(e.ultimoTextoMs)) return "sin-voz";
  return "escuchando";
}

export type VistaEscucha = {
  salud: SaludVoz;
  motor: MotorVoz | null;
  respaldo: boolean;
  /** Latencias del motor activo (ElevenLabs en vivo), para el estado del estudio. */
  latencia: LatenciaVoz | null;
  /** Una línea para el speaker. */
  titulo: string;
  /** Qué hacer, si hay algo que hacer. */
  detalle: string | null;
  /** «aviso» pide atención; «ok» es estado normal. */
  tono: "ok" | "aviso";
};

/** Lo que se le muestra al speaker: siempre dice la verdad sobre si su voz está llegando. */
export function vistaEscucha(e: EstadoEscucha, ahora: number): VistaEscucha {
  const salud = saludDe(e, ahora);
  const motor = motorActivo(e);
  const base = { salud, motor, respaldo: e.respaldo, latencia: motor ? e.latencia : null };
  const via = viaDe(e, motor);
  switch (salud) {
    case "sin-transcripcion":
      return {
        ...base,
        titulo: "Sin subtítulos",
        detalle: motor ? "Te oigo pero no llega texto. Hablá más cerca del micrófono." : (e.motivo ?? "No hay cómo transcribir en este navegador."),
        tono: "aviso",
      };
    case "sin-voz":
      return { ...base, titulo: "No llega tu voz", detalle: "Revisá que el micrófono no esté silenciado o tapado.", tono: "aviso" };
    case "te-escucho":
      return { ...base, titulo: "Te escucho", detalle: via, tono: "ok" };
    case "iniciando":
      return { ...base, titulo: "Preparando el micrófono", detalle: via, tono: "ok" };
    case "escuchando":
      return { ...base, titulo: "Escuchando", detalle: via, tono: "ok" };
  }
}

/**
 * Whisper inventa frases de relleno cuando el tramo es casi silencio (créditos de subtítulos,
 * despedidas de YouTube). Si el tramo entero es una de esas, se descarta.
 */
const ALUCINACIONES = [
  /subt[ií]tulos?\s+(realizados|creados|hechos)?\s*(por|de)\s+(la\s+comunidad|amara)/i,
  /amara\.org/i,
  /^[¡!\s]*(muchas\s+)?gracias(\s+por\s+(ver|mirar)(\s+el\s+v[ií]deo)?)?[.!\s]*$/i,
  /^[¡!\s]*suscr[ií]b(ete|anse)(\s+al\s+canal)?[.!\s]*$/i,
  /^[¡!\s]*(hasta\s+la\s+pr[oó]xima|nos\s+vemos\s+en\s+el\s+pr[oó]ximo\s+v[ií]deo)[.!\s]*$/i,
  /^[\s.…♪*-]*$/,
];

export function esAlucinacion(texto: string): boolean {
  const t = texto.trim();
  return ALUCINACIONES.some((r) => r.test(t));
}
