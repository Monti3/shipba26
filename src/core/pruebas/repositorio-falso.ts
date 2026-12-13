import type { CharlaGuardada, ReelGuardado, SlideGuardada } from "../dominio/archivo";
import type { RepositorioDeCharlas } from "../puertos";

/**
 * Repositorio de charlas en memoria, para tests. Guarda el orden de las llamadas (`bitacora`) y
 * deja hacer fallar o demorar cualquier método: `repo.fallar.crear = "sin red"`.
 */
export function repositorioFalso() {
  const charlas = new Map<string, CharlaGuardada>();
  const slides = new Map<string, SlideGuardada>();
  const reels = new Map<string, ReelGuardado>();
  const clips = new Map<string, { tipo: string; bytes: number }>();
  const bitacora: string[] = [];
  const fallar: Partial<Record<keyof RepositorioDeCharlas, string>> = {};
  /** Si se define, cada llamada espera a que el test llame a `soltar()`. */
  let compuerta: Promise<void> | null = null;
  let soltar: () => void = () => {};

  const paso = async (metodo: keyof RepositorioDeCharlas, detalle = "") => {
    bitacora.push(detalle ? `${metodo} ${detalle}` : metodo);
    if (compuerta) await compuerta;
    if (fallar[metodo]) throw new Error(fallar[metodo]);
  };
  const laCharla = (id: string) => {
    const c = charlas.get(id);
    if (!c) throw new Error("No existe esa charla");
    return c;
  };
  const deCharla = <T extends { charlaId: string; orden: number }>(m: Map<string, T>, id: string) =>
    [...m.values()].filter((x) => x.charlaId === id).sort((a, b) => a.orden - b.orden);

  const repositorio: RepositorioDeCharlas = {
    async crear(c) {
      await paso("crear", c.codigo);
      charlas.set(c.id, {
        ...c,
        descripcion: null,
        estado: "en_vivo",
        terminoEn: null,
        duracionS: null,
        publicadaEn: null,
        portadaUrl: null,
        creadoEn: c.empezoEn,
      });
    },
    async guardarSlides(filas) {
      await paso("guardarSlides", filas.map((f) => f.titulo).join(","));
      filas.forEach((f) => slides.set(f.id, f));
    },
    async subirClip(ruta, archivo, tipo) {
      await paso("subirClip", ruta);
      clips.set(ruta, { tipo, bytes: archivo.size });
      return `https://clips.prueba/${ruta}`;
    },
    async guardarReel(reel) {
      await paso("guardarReel", reel.titulo ?? "");
      reels.set(reel.id, reel);
    },
    async cerrar(id, cierre) {
      await paso("cerrar");
      charlas.set(id, { ...laCharla(id), estado: "terminada", ...cierre });
    },
    async listar() {
      await paso("listar");
      return [...charlas.values()].map((c) => ({
        ...c,
        slides: deCharla(slides, c.id).length,
        reels: deCharla(reels, c.id).length,
        reelsPublicados: deCharla(reels, c.id).filter((r) => r.estado === "publicado").length,
      }));
    },
    async leer(id) {
      await paso("leer");
      const charla = charlas.get(id);
      return charla ? { charla, slides: deCharla(slides, id), reels: deCharla(reels, id) } : null;
    },
    async renombrar(id, titulo) {
      await paso("renombrar");
      charlas.set(id, { ...laCharla(id), titulo });
    },
    async marcarReel(id, estado) {
      await paso("marcarReel", estado);
      const r = reels.get(id);
      if (r) reels.set(id, { ...r, estado });
    },
    async publicar(id) {
      await paso("publicar");
      const c = { ...laCharla(id), estado: "publicada" as const, publicadaEn: "2026-12-13T12:00:00.000Z" };
      charlas.set(id, c);
      deCharla(reels, id).forEach((r) => r.estado === "aprobado" && reels.set(r.id, { ...r, estado: "publicado", publicadoEn: c.publicadaEn }));
      return c;
    },
    async despublicar(id) {
      await paso("despublicar");
      const c = { ...laCharla(id), estado: "terminada" as const, publicadaEn: null };
      charlas.set(id, c);
      deCharla(reels, id).forEach((r) => r.estado === "publicado" && reels.set(r.id, { ...r, estado: "aprobado", publicadoEn: null }));
      return c;
    },
    async borrar(id) {
      await paso("borrar");
      charlas.delete(id);
    },
  };

  return {
    repositorio,
    charlas,
    slides,
    reels,
    clips,
    bitacora,
    fallar,
    /** Deja las llamadas esperando hasta `soltar()`. */
    frenar() {
      compuerta = new Promise<void>((r) => (soltar = r));
    },
    soltar() {
      soltar();
      compuerta = null;
    },
  };
}
