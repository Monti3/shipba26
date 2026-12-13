import { RICA_2D, RICA_CAUSA, RICA_COMPARACION, RICA_METAFORA, RICA_PROCESO, RICA_PROPORCION } from "@/lib/ejemplos-ricas";
import type { Charla, CharlaCompleta, CharlaResumen, Perfil, ReelDelFeed, ReelPublicado, SlidePublicada } from "./tipos-lectura";
import { portadaDe } from "./portada";

/**
 * MODO DEMO de la app del oyente. Todo lo de ejemplo vive en este archivo.
 *
 * Charlas inventadas y neutrales, con slides reales del kit (`ejemplos-ricas.ts`) y los clips
 * de prueba de `public/fixtures`. Sirve mientras las tablas `charlas`, `slides`, `reels` y
 * `perfiles` no existen o están vacías.
 *
 * CÓMO APAGARLO: `NEXT_PUBLIC_DEMO_OYENTE=nunca` en el entorno (o cambiar `POR_DEFECTO` acá).
 *   · "auto"    (por defecto) → ejemplos solo si la base falla o no tiene nada publicado.
 *   · "nunca"   → nunca se muestran ejemplos: si no hay datos, las pantallas quedan vacías.
 *   · "siempre" → siempre ejemplos, sin tocar la base (ensayos, capturas, sin red).
 * Los ids de ejemplo empiezan con «demo-»: no chocan con los uuid reales.
 */

export type ModoDemo = "auto" | "nunca" | "siempre";
const POR_DEFECTO: ModoDemo = "auto";

export function modoDemo(valor: string | undefined = process.env.NEXT_PUBLIC_DEMO_OYENTE): ModoDemo {
  return valor === "auto" || valor === "nunca" || valor === "siempre" ? valor : POR_DEFECTO;
}

export const esIdDemo = (id: string) => id.startsWith("demo-");

/* ----------------------------- datos ----------------------------- */

const PERFILES: Perfil[] = [
  { id: "demo-p1", nombre: "Lucía Ferreyra", rol: "speaker", avatar_url: null },
  { id: "demo-p2", nombre: "Martín Acosta", rol: "speaker", avatar_url: null },
  { id: "demo-p3", nombre: "Carla Benítez", rol: "speaker", avatar_url: null },
];

type Semilla = {
  id: string;
  speaker: string;
  titulo: string;
  descripcion: string;
  dia: string;
  duracion_s: number;
  slides: [titulo: string, idea: string, tipo: string, tema: string, rica: string][];
  reels: [titulo: string, clip: 1 | 2 | 3, duracion_s: number][];
};

const SEMILLAS: Semilla[] = [
  {
    id: "demo-prototipo",
    speaker: "demo-p1",
    titulo: "Del prototipo al lanzamiento",
    descripcion: "Cómo llevar una idea a manos de gente real en ciclos cortos, sin enamorarse de la primera versión.",
    dia: "2026-12-10T19:00:00Z",
    duracion_s: 22 * 60 + 40,
    slides: [
      ["De la idea al lanzamiento", "Cuatro pasos que se repiten: cada vuelta deja algo que se puede probar.", "proceso", "Ciclo de producto", RICA_PROCESO],
      ["Cómo se toma una decisión", "Del ruido a la acción: juntar, separar hechos de opiniones, elegir y revisar.", "proceso", "Decidir", RICA_2D],
      ["Juntos pesa más", "El valor no está en cada pieza sino en cómo se conectan.", "concepto", "Equipo", RICA_METAFORA],
    ],
    reels: [
      ["La versión más chica que se pueda probar", 1, 15],
      ["Medís, no opinás", 2, 14],
    ],
  },
  {
    id: "demo-automatizar",
    speaker: "demo-p2",
    titulo: "Automatizar sin perder el criterio",
    descripcion: "Cuándo conviene dejar una tarea a mano, cuándo automatizarla y qué se rompe cuando se automatiza de más.",
    dia: "2026-12-08T22:30:00Z",
    duracion_s: 17 * 60 + 5,
    slides: [
      ["¿A mano o automático?", "Con poco volumen gana lo manual; el cruce llega antes de lo que parece.", "comparacion", "Automatización", RICA_COMPARACION],
      ["Menos fricción, más flujo", "Cada traba frena todo lo que viene detrás.", "mecanismo", "Flujo de trabajo", RICA_CAUSA],
      ["Una de cada cuatro", "La proporción, a escala humana: qué parte del tiempo se va en repetir.", "dato", "Tiempo", RICA_PROPORCION],
    ],
    reels: [
      ["El cruce llega antes de lo que parece", 3, 16],
      ["Una traba frena todo lo que viene detrás", 1, 15],
    ],
  },
  {
    id: "demo-decidir",
    speaker: "demo-p3",
    titulo: "Equipos que deciden mejor",
    descripcion: "Un método simple para que una decisión de equipo no dependa de quién habla más fuerte.",
    dia: "2026-12-05T18:15:00Z",
    duracion_s: 12 * 60 + 30,
    slides: [
      ["Cómo se toma una decisión", "Cuatro momentos, siempre en el mismo orden.", "proceso", "Método", RICA_2D],
      ["Una de cada cuatro", "Decisiones que se vuelven a discutir al mes (ejemplo).", "dato", "Revisión", RICA_PROPORCION],
    ],
    // Sin reels: su portada es la primera slide.
    reels: [],
  },
];

const masSegundos = (iso: string, s: number) => new Date(new Date(iso).getTime() + s * 1000).toISOString();

function armar(s: Semilla): CharlaCompleta {
  const termino = masSegundos(s.dia, s.duracion_s);
  const publicada = masSegundos(s.dia, s.duracion_s + 600);
  const charla: Charla = {
    id: s.id,
    codigo: "",
    speaker_id: s.speaker,
    titulo: s.titulo,
    descripcion: s.descripcion,
    estado: "publicada",
    empezo_en: s.dia,
    termino_en: termino,
    duracion_s: s.duracion_s,
    publicada_en: publicada,
    portada_url: null,
    creado_en: s.dia,
  };
  const paso = Math.floor((s.duracion_s * 1000) / (s.slides.length + 1));
  const slides: SlidePublicada[] = s.slides.map(([titulo, idea, tipo, tema, rica], i) => ({
    id: `${s.id}-s${i + 1}`,
    charla_id: s.id,
    orden: i,
    titulo,
    idea,
    tipo,
    tema,
    html_base: null,
    html_rica: rica,
    t_ms: 20_000 + paso * i,
  }));
  const reels: ReelPublicado[] = s.reels.map(([titulo, clip, duracion_s], i) => ({
    id: `${s.id}-r${i + 1}`,
    charla_id: s.id,
    orden: i,
    titulo,
    video_url: `/fixtures/clip-prueba-${clip}.mp4`,
    miniatura_url: null,
    formato: "camara",
    duracion_s,
    estado: "publicado",
    t_inicio_ms: 20_000 + paso * i,
    t_fin_ms: 20_000 + paso * i + duracion_s * 1000,
    creado_en: termino,
    // Escalonados para que el feed mezcle charlas en vez de mostrarlas en bloque.
    publicado_en: masSegundos(publicada, 60 - i * 86_400 * 2.2),
  }));
  return { ...charla, speaker: PERFILES.find((p) => p.id === s.speaker) ?? null, slides, reels };
}

const CHARLAS: CharlaCompleta[] = SEMILLAS.map(armar);

const porFechaDesc = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");

/* ----------------------------- lecturas ----------------------------- */

export function charlasDemo(): CharlaResumen[] {
  return CHARLAS.map(({ slides, reels, ...c }) => ({
    ...c,
    cantidadSlides: slides.length,
    cantidadReels: reels.length,
    portada: portadaDe(c, reels, slides),
  })).sort((a, b) => porFechaDesc(a.publicada_en, b.publicada_en));
}

export function charlaDemo(id: string): CharlaCompleta | null {
  return CHARLAS.find((c) => c.id === id) ?? null;
}

export function reelsDemo(): ReelDelFeed[] {
  return CHARLAS.flatMap((c) => c.reels.map((r) => ({ ...r, charla: { id: c.id, titulo: c.titulo }, speaker: c.speaker }))).sort(
    (a, b) => porFechaDesc(a.publicado_en, b.publicado_en),
  );
}

export function reelDemo(id: string): ReelDelFeed | null {
  return reelsDemo().find((r) => r.id === id) ?? null;
}
