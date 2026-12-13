/** Textos cortos para mostrar lo publicado. Zona fija: el servidor y el navegador escriben lo mismo. */

const FECHA = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

export function fechaCorta(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : FECHA.format(d).replace(/\./g, "");
}

/** «22 min», «1 h 05 min», «45 s». */
export function duracionLarga(s: number): string {
  if (!s) return "";
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** «1:05» para un punto de la charla o lo que dura un reel. */
export function reloj(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const plural = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;

/** URL pública del sitio, para Open Graph. */
export function urlDelSitio(): string {
  const v = process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (!v) return "http://localhost:3000";
  return v.startsWith("http") ? v : `https://${v}`;
}
