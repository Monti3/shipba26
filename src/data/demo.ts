import type { PaletteKey } from "@/design/aura/palettes";

/** Contenido de muestra del inicio hasta que exista la plataforma (LG-29). */

export type Talk = {
  id: string;
  title: string;
  speaker: string;
  topic: string;
  palette: PaletteKey;
  seed: number;
  live: boolean;
  watching?: number;
  minute?: string;
  reels: number;
};

export type ReelItem = {
  id: string;
  hook: string;
  talk: string;
  palette: PaletteKey;
  seed: number;
  duration: string;
  views: string;
};

export const talks: Talk[] = [
  { id: "cardio", title: "Cirugía cardíaca, explicada en 10 minutos", speaker: "Lucía Ferrari", topic: "Salud", palette: "acido", seed: 1.3, live: true, watching: 412, minute: "06:41", reels: 4 },
  { id: "vuelo", title: "Cómo vuela un avión de 400 toneladas", speaker: "Martín Ibarra", topic: "Ciencia", palette: "marea", seed: 4.1, live: true, watching: 238, minute: "12:05", reels: 6 },
  { id: "bitcoin", title: "Bitcoin, sin humo", speaker: "Sofía Paz", topic: "Negocios", palette: "solar", seed: 7.7, live: true, watching: 190, minute: "03:18", reels: 2 },
  { id: "motor", title: "El motor de 4 tiempos, desarmado", speaker: "Juan Pérez", topic: "Tecnología", palette: "ion", seed: 2.6, live: false, reels: 9 },
];

export const reels: ReelItem[] = [
  { id: "r1", hook: "Le abren el pecho para esquivar un tapón", talk: "Cirugía cardíaca", palette: "acido", seed: 3.2, duration: "0:28", views: "1,2 k" },
  { id: "r2", hook: "Así levanta vuelo un avión de 400 t", talk: "Cómo vuela un avión", palette: "marea", seed: 5.5, duration: "0:34", views: "980" },
  { id: "r3", hook: "Por qué nadie puede falsificar un bitcoin", talk: "Bitcoin, sin humo", palette: "solar", seed: 8.9, duration: "0:22", views: "2,4 k" },
  { id: "r4", hook: "La chispa que mueve tu auto, en cámara lenta", talk: "Motor de 4 tiempos", palette: "ion", seed: 6.4, duration: "0:31", views: "3,1 k" },
  { id: "r5", hook: "Tu corazón también tiene cañerías", talk: "Cirugía cardíaca", palette: "acido", seed: 9.8, duration: "0:19", views: "611" },
];
