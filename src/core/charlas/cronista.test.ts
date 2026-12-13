import { describe, expect, it } from "vitest";
import { aplicarLectura } from "../dominio/lienzo";
import { lienzoVacio, type EstadoLienzo } from "../dominio/slide";
import { lectura, lecturaRica } from "../pruebas/fabricas";
import { repositorioFalso } from "../pruebas/repositorio-falso";
import { crearCronista } from "./cronista";

function armar() {
  const repo = repositorioFalso();
  let ahora = Date.parse("2026-12-13T15:00:00.000Z");
  let n = 0;
  const cronista = crearCronista({
    repositorio: repo.repositorio,
    reloj: { ahora: () => ahora, esperar: () => () => {} },
    // Cada id sale distinto y predecible.
    azar: (cuantos) => Array.from({ length: cuantos }, () => ++n),
    dibujarBase: (s) => `<base>${s.titulo}</base>`,
    miniatura: async () => new Blob(["jpg"], { type: "image/jpeg" }),
  });
  const empezar = () => cronista.empezar({ codigo: "ABCDE", speakerId: "ana", titulo: "El corazón", paleta: null });
  return { cronista, repo, empezar, estado: () => cronista.store.obtener(), avanzar: (ms: number) => void (ahora += ms) };
}

/** Deja correr la cola de guardados. */
const asentar = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise<void>((r) => setTimeout(r, 0));
};

const conSlide = (l: EstadoLienzo, titulo: string, t = 1000) => aplicarLectura(l, lectura({ titulo, accion: "nueva" }), t, "ventana").estado;
const video = () => new Blob(["video"], { type: "video/webm" });

describe("cronista: la charla queda guardada mientras pasa", () => {
  it("abre la charla al salir en vivo, con un id propio", async () => {
    const { empezar, repo, estado } = armar();
    const id = empezar();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(estado()).toMatchObject({ fase: "abriendo", charlaId: id, pendientes: 1 });
    await asentar();
    expect(estado()).toMatchObject({ fase: "abierta", pendientes: 0, error: null });
    expect(repo.charlas.get(id)).toMatchObject({ codigo: "ABCDE", speakerId: "ana", titulo: "El corazón", estado: "en_vivo", empezoEn: "2026-12-13T15:00:00.000Z" });
  });

  it("guarda cada slide una vez y la vuelve a guardar solo cuando cambia", async () => {
    const { cronista, empezar, repo, estado } = armar();
    empezar();
    let l = conSlide(lienzoVacio(), "Qué es el corazón");
    cronista.tablero(l);
    cronista.tablero(l); // el mismo tablero (otro render): no repite
    await asentar();
    expect(repo.bitacora.filter((b) => b.startsWith("guardarSlides"))).toEqual(["guardarSlides Qué es el corazón"]);
    expect(estado().slides).toBe(1);

    l = conSlide(l, "Cómo late", 9000);
    cronista.tablero(l);
    await asentar();
    expect(repo.bitacora.at(-1)).toBe("guardarSlides Cómo late");
    const filas = [...repo.slides.values()];
    expect(filas.map((f) => [f.orden, f.titulo, f.htmlBase, f.htmlRica, f.tMs])).toEqual([
      [0, "Qué es el corazón", "<base>Qué es el corazón</base>", null, 1000],
      [1, "Cómo late", "<base>Cómo late</base>", null, 9000],
    ]);
  });

  it("la slide interactiva se guarda recién cuando está lista, sobre la misma fila", async () => {
    const { cronista, empezar, repo } = armar();
    empezar();
    let l = aplicarLectura(lienzoVacio(), lecturaRica({ titulo: "Bypass" }), 1000, "v").estado;
    const id = l.orden[0];
    cronista.tablero(l);
    const rica = (cambio: object) => (l = { ...l, slides: { ...l.slides, [id]: { ...l.slides[id], rica: { ...l.slides[id].rica, ...cambio } } } });
    cronista.tablero(rica({ estado: "generando", version: 1 }));
    cronista.tablero(rica({ estado: "probando", html: "<canvas></canvas>" }));
    await asentar();
    expect(repo.bitacora.filter((b) => b.startsWith("guardarSlides"))).toHaveLength(1);
    expect([...repo.slides.values()][0].htmlRica).toBeNull();

    cronista.tablero(rica({ estado: "lista" }));
    await asentar();
    expect(repo.slides.size).toBe(1);
    expect([...repo.slides.values()][0]).toMatchObject({ titulo: "Bypass", htmlRica: "<canvas></canvas>" });
  });

  it("un reel: sube el video a <charla>/<reel>.webm, su miniatura, y guarda la fila en borrador", async () => {
    const { cronista, empezar, repo, avanzar, estado } = armar();
    const charlaId = empezar();
    avanzar(30_000);
    const url = await cronista.reel({ id: "reel-1", titulo: "Qué es un bypass", tipo: "video/webm;codecs=vp9,opus", duracionMs: 12_340 }, video());
    const [fila] = [...repo.reels.values()];
    expect(url).toBe(`https://clips.prueba/${charlaId}/${fila.id}.webm`);
    expect([...repo.clips.entries()]).toEqual([
      [`${charlaId}/${fila.id}.webm`, { tipo: "video/webm", bytes: 5 }],
      [`${charlaId}/${fila.id}.jpg`, { tipo: "image/jpeg", bytes: 3 }],
    ]);
    expect(fila).toMatchObject({
      charlaId,
      orden: 0,
      titulo: "Qué es un bypass",
      estado: "borrador",
      formato: "camara",
      duracionS: 12.3,
      tInicioMs: 17_660,
      tFinMs: 30_000,
      videoUrl: url,
      miniaturaUrl: `https://clips.prueba/${charlaId}/${fila.id}.jpg`,
    });
    expect(estado().reels).toBe(1);
  });

  it("terminar espera a lo pendiente y deja la charla terminada con su duración", async () => {
    const { cronista, empezar, repo, estado } = armar();
    const id = empezar();
    repo.frenar();
    cronista.tablero(conSlide(lienzoVacio(), "Una idea"));
    void cronista.reel({ id: "reel-1", titulo: "Cierre", tipo: "video/mp4", duracionMs: 8000 }, video());
    let listo = false;
    void cronista.terminar({ duracionS: 95 }).then(() => (listo = true));
    await asentar();
    expect(listo).toBe(false);
    expect(estado().fase).toBe("cerrando");
    expect(estado().pendientes).toBeGreaterThan(0);

    repo.soltar();
    await asentar();
    expect(listo).toBe(true);
    expect(estado()).toMatchObject({ fase: "cerrada", pendientes: 0, slides: 1, reels: 1, error: null });
    expect(repo.charlas.get(id)).toMatchObject({ estado: "terminada", duracionS: 95, terminoEn: "2026-12-13T15:00:00.000Z" });
    // El orden es el contrato: primero existe la charla, al final se cierra.
    expect(repo.bitacora[0]).toBe("crear ABCDE");
    expect(repo.bitacora.at(-1)).toBe("cerrar");
    // Lo que llega después de terminar (el último reel, una interactiva tardía) se guarda sin reabrir la charla.
    const tarde = await cronista.reel({ id: "reel-2", titulo: "Cierre de la charla", tipo: "video/mp4", duracionMs: 9000 }, video());
    expect(tarde).toMatch(/\.mp4$/);
    expect(repo.reels.size).toBe(2);
    expect(repo.charlas.get(id)?.estado).toBe("terminada");
    expect(estado()).toMatchObject({ fase: "cerrada", pendientes: 0, reels: 2 });
  });

  it("si la charla no se puede abrir, no rompe nada: el reel vuelve null y el estudio sigue", async () => {
    const { cronista, empezar, repo, estado } = armar();
    repo.fallar.crear = "new row violates row-level security policy";
    empezar();
    cronista.tablero(conSlide(lienzoVacio(), "Una idea"));
    const url = await cronista.reel({ id: "reel-1", titulo: "x", tipo: "video/webm", duracionMs: 7000 }, video());
    await cronista.terminar({ duracionS: 10 });
    expect(url).toBeNull();
    expect(cronista.activo()).toBe(false);
    expect(estado()).toMatchObject({ fase: "sin-guardar", pendientes: 0, error: "new row violates row-level security policy" });
    expect(repo.bitacora).toEqual(["crear ABCDE"]);
  });

  it("un guardado que falla se avisa y se reintenta con el próximo cambio del tablero", async () => {
    const { cronista, empezar, repo, estado } = armar();
    empezar();
    repo.fallar.guardarSlides = "sin conexión";
    let l = conSlide(lienzoVacio(), "Primera");
    cronista.tablero(l);
    await asentar();
    expect(estado()).toMatchObject({ fase: "abierta", error: "sin conexión", slides: 0, pendientes: 0 });

    delete repo.fallar.guardarSlides;
    l = conSlide(l, "Segunda", 9000);
    cronista.tablero(l);
    await asentar();
    expect(repo.bitacora.at(-1)).toBe("guardarSlides Primera,Segunda");
    expect(estado()).toMatchObject({ error: null, slides: 2 });
  });

  it("si falla la subida del video, el reel no se guarda y devuelve null (lo sube el camino del vivo)", async () => {
    const { cronista, empezar, repo, estado } = armar();
    empezar();
    repo.fallar.subirClip = "Payload too large";
    expect(await cronista.reel({ id: "reel-1", titulo: "x", tipo: "video/webm", duracionMs: 7000 }, video())).toBeNull();
    expect(repo.reels.size).toBe(0);
    expect(estado().error).toBe("Payload too large");
  });

  it("sin empezar (sin cuenta) no guarda nada", async () => {
    const { cronista, repo } = armar();
    cronista.tablero(conSlide(lienzoVacio(), "Una idea"));
    expect(await cronista.reel({ id: "reel-1", titulo: "x", tipo: "video/webm", duracionMs: 7000 }, video())).toBeNull();
    await cronista.terminar({ duracionS: 3 });
    expect(cronista.activo()).toBe(false);
    expect(repo.bitacora).toEqual([]);
  });

  it("reiniciar con una charla en vivo la cierra y deja todo limpio para la próxima", async () => {
    const { cronista, empezar, repo, estado, avanzar } = armar();
    const primera = empezar();
    cronista.tablero(conSlide(lienzoVacio(), "Una idea"));
    avanzar(42_000);
    cronista.reiniciar();
    expect(estado()).toEqual({ fase: "inactivo", charlaId: null, pendientes: 0, slides: 0, reels: 0, error: null });
    await asentar();
    expect(repo.charlas.get(primera)).toMatchObject({ estado: "terminada", duracionS: 42 });

    // La charla siguiente arranca de cero: otra fila, y la misma slide local se guarda de nuevo.
    const segunda = empezar();
    expect(segunda).not.toBe(primera);
    cronista.tablero(conSlide(lienzoVacio(), "Una idea"));
    await asentar();
    expect([...repo.slides.values()].map((s) => s.charlaId)).toEqual([primera, segunda]);
    expect(estado()).toMatchObject({ fase: "abierta", charlaId: segunda, slides: 1 });
  });
});
