import { describe, expect, it } from "vitest";
import { ESPERA_PRUEBA_MS, tokenDe } from "../dominio/slide";
import { lectura, lecturaRica, segmento } from "../pruebas/fabricas";
import { puertosFalsos } from "../pruebas/puertos-falsos";
import { crearSesionEnVivo } from "./orquestador";

function enVivo(opciones?: { conPublico?: boolean }) {
  const { puertos, mundo } = puertosFalsos(opciones);
  const sesion = crearSesionEnVivo(puertos);
  const codigo = sesion.iniciar();
  return { sesion, mundo, codigo, estado: () => sesion.store.obtener() };
}
const aviso = (id: string, version: number, tipo: "listo" | "error", detalle?: string) => ({ lg: true, token: tokenDe(id, "rica", version), tipo, detalle });

describe("una charla de punta a punta (puertos de mentira)", () => {
  it("voz → lectura → slide → slide rica → público → reel", async () => {
    const { sesion, mundo, codigo, estado } = enVivo();
    expect(codigo).toBe("ABCDE");
    expect(mundo).toMatchObject({ canalAbierto: "ABCDE", vozActiva: true, grabando: true });
    expect(mundo.publicados.some((e) => e.tipo === "instantanea" && e.instantanea.estado.vivo)).toBe(true);

    // El speaker habla: subtítulos al público y, a los 6 s, una lectura al motor.
    mundo.balbucear("el corazón");
    mundo.decir(segmento(0, 6, "El corazón es una bomba."));
    expect(mundo.anotado).toEqual(["El corazón es una bomba."]);
    expect(mundo.publicados.at(-1)).toEqual({ tipo: "subtitulo", subtitulo: { parcial: "", final: "El corazón es una bomba." } });
    expect(mundo.lecturas).toHaveLength(1);
    expect(mundo.lecturas[0].pedido).toMatchObject({ ventana: "El corazón es una bomba.", tMs: 6000 });

    // El motor contesta: nace la slide, se pide la rica y el tablero viaja al público.
    mundo.avanzar(900);
    mundo.lecturas[0].resolver(lecturaRica());
    await mundo.asentar();
    expect(estado().lienzo.orden).toEqual(["s1"]);
    expect(estado().director.ultima?.ms).toBe(900);
    expect(mundo.ricas).toHaveLength(1);
    expect(mundo.publicados.at(-1)).toMatchObject({ tipo: "lienzo", lienzo: { actual: "s1" } });

    // El código llega de a poco (se vuelca agrupado), termina, se prueba y el iframe avisa «listo».
    mundo.ricas[0].alParcial("<scr");
    mundo.ricas[0].alParcial("<script>");
    expect(estado().parciales).toEqual({});
    mundo.avanzar(60);
    expect(estado().parciales).toEqual({ s1: "<script>" });
    mundo.ricas[0].resolver({ html: "<b>corazón</b>", ms: 4000 });
    await mundo.asentar();
    expect(estado().lienzo.slides.s1.rica.estado).toBe("probando");
    sesion.mensajeDeSlide(aviso("s1", 1, "listo"));
    expect(estado().lienzo.slides.s1.rica.estado).toBe("lista");
    const ultimoLienzo = mundo.publicados.filter((e) => e.tipo === "lienzo").at(-1);
    expect(ultimoLienzo).toMatchObject({ lienzo: { slides: { s1: { rica: { estado: "lista", html: "<b>corazón</b>" } } } } });
    // La vigilancia quedó cancelada: pasar el tiempo no rompe una slide lista.
    mundo.avanzar(ESPERA_PRUEBA_MS + 1);
    expect(estado().lienzo.slides.s1.rica.estado).toBe("lista");

    // Idea nueva: se corta el reel de la anterior, se sube y se publica.
    mundo.decir(segmento(6, 14, "Ahora hablemos de las arterias."));
    mundo.lecturas[1].resolver(lectura({ titulo: "Arterias" }));
    await mundo.asentar();
    expect(mundo.cortes).toEqual(["Qué es el corazón"]);
    mundo.entregarReel({ id: "reel-1", titulo: "Qué es el corazón", tipo: "video/mp4", duracionMs: 14000, texto: "El corazón…", urlLocal: "blob:1" });
    await mundo.asentar();
    expect(mundo.subidas).toEqual([{ codigo: "ABCDE", id: "reel-1" }]);
    expect(estado().reels[0]).toMatchObject({ estado: "publicado", urlPublica: "https://clips/reel.mp4" });
    expect(mundo.publicados.at(-1)).toMatchObject({ tipo: "reel", reel: { id: "reel-1", url: "https://clips/reel.mp4" } });

    // Fin: se apaga la captura y el público se entera.
    sesion.terminar();
    expect(mundo).toMatchObject({ vozActiva: false, grabando: false });
    expect(mundo.publicados.filter((e) => e.tipo === "estado").at(-1)).toEqual({ tipo: "estado", estado: { vivo: false, inicio: null } });
  });

  it("si la slide nunca avisa, vence, reintenta y a la segunda queda la base", async () => {
    const { mundo, estado } = enVivo();
    mundo.decir(segmento(0, 6));
    mundo.lecturas[0].resolver(lecturaRica());
    await mundo.asentar();
    mundo.ricas[0].resolver({ html: "<b>muda</b>", ms: 1 });
    await mundo.asentar();
    mundo.avanzar(ESPERA_PRUEBA_MS);
    expect(mundo.ricas).toHaveLength(2);
    expect(mundo.ricas[1].pedido.reintento).toEqual({ error: "la slide no terminó de cargar", codigo: "<b>muda</b>" });
    mundo.ricas[1].rechazar(new Error("HTTP 502"));
    await mundo.asentar();
    expect(estado().lienzo.slides.s1.rica).toMatchObject({ estado: "fallo", error: "HTTP 502" });
  });

  it("una lectura con forma inválida no rompe nada: se registra y se sigue", async () => {
    const { mundo, estado } = enVivo();
    mundo.decir(segmento(0, 6));
    mundo.lecturas[0].resolver({ accion: "inventada" } as never);
    await mundo.asentar();
    expect(estado().lienzo.orden).toEqual([]);
    expect(estado().registro.at(-1)?.tipo).toBe("error");
    expect(estado().director.enVuelo).toBe(false);
  });

  it("reiniciar aborta lo que estaba en curso y descarta respuestas tardías", async () => {
    const { sesion, mundo, estado } = enVivo();
    mundo.decir(segmento(0, 6));
    mundo.lecturas[0].resolver(lecturaRica());
    await mundo.asentar();
    mundo.decir(segmento(6, 14));
    sesion.reiniciar();
    expect(mundo.ricas[0].signal?.aborted).toBe(true);
    mundo.ricas[0].resolver({ html: "tarde", ms: 1 });
    mundo.lecturas[1].resolver(lectura());
    await mundo.asentar();
    expect(estado().lienzo.orden).toEqual([]);
  });

  it("sin servicio público la charla funciona igual, sin sala ni subidas", async () => {
    const { mundo, codigo, estado } = enVivo({ conPublico: false });
    expect(codigo).toBeNull();
    expect(mundo.canalAbierto).toBeNull();
    mundo.entregarReel({ id: "reel-1", titulo: "t", tipo: "video/webm", duracionMs: 7000, texto: "", urlLocal: "blob:1" });
    await mundo.asentar();
    expect(estado().reels[0].estado).toBe("local");
    expect(mundo.subidas).toEqual([]);
    expect(mundo.publicados).toEqual([]);
  });

  it("sirve para una charla grabada: segmentos de afuera y fin de charla", async () => {
    const { puertos, mundo } = puertosFalsos();
    const sesion = crearSesionEnVivo(puertos, { modo: "simulado" });
    sesion.recibirSegmento(segmento(0, 2, "Corto"));
    expect(mundo.lecturas).toHaveLength(0);
    sesion.finDeCharla();
    expect(mundo.lecturas).toHaveLength(1);
    mundo.lecturas[0].resolver(lectura());
    await mundo.asentar();
    expect(sesion.store.obtener().lienzo.orden).toEqual(["s1"]);
    expect(mundo.cortes).toEqual([]);
  });

  it("destruir suelta todo", () => {
    const { sesion, mundo } = enVivo();
    sesion.destruir();
    expect(mundo).toMatchObject({ canalAbierto: null, vozActiva: false, grabando: false });
  });
});
