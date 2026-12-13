import { describe, expect, it } from "vitest";
import { esIdDemo, modoDemo, reelsDemo } from "@/lib/db/demo";
import { charla, charlasPublicadas, perfilSpeaker, reelPublicado, reelsPublicados, type ClienteLectura, type Consulta, type Fuente } from "@/lib/db/lecturas";

/* ---------------- cliente simulado: tablas en memoria con los filtros que usan las lecturas ---------------- */

type Fila = Record<string, unknown>;
type Tablas = Record<string, Fila[]>;

function clienteSimulado(tablas: Tablas, opciones: { falla?: string } = {}) {
  const pedidos: string[] = [];
  const cliente: ClienteLectura = {
    from(tabla) {
      pedidos.push(tabla);
      let filas = [...(tablas[tabla] ?? [])];
      let columnas: string[] | null = null;
      const error = opciones.falla ?? (tabla in tablas ? null : `Could not find the table 'public.${tabla}' in the schema cache`);
      const consulta: Consulta = {
        select(cols) {
          columnas = cols === "*" ? null : cols.split(",");
          return consulta;
        },
        eq(col, valor) {
          filas = filas.filter((f) => f[col] === valor);
          return consulta;
        },
        in(col, valores) {
          filas = filas.filter((f) => valores.includes(f[col] as string));
          return consulta;
        },
        order(col, o) {
          const signo = o?.ascending === false ? -1 : 1;
          filas.sort((a, b) => (a[col]! < b[col]! ? -signo : a[col]! > b[col]! ? signo : 0));
          return consulta;
        },
        range(desde, hasta) {
          filas = filas.slice(desde, hasta + 1);
          return consulta;
        },
        then(alCumplir, alFallar) {
          const data = filas.map((f) => (columnas ? Object.fromEntries(columnas.map((c) => [c, f[c]])) : f));
          return Promise.resolve(error ? { data: null, error: { message: error, code: "PGRST205" } } : { data, error: null }).then(alCumplir, alFallar);
        },
      };
      return consulta;
    },
  };
  return { cliente, pedidos };
}

const perfil = (id: string, nombre: string) => ({ id, nombre, rol: "speaker", avatar_url: null });
const filaCharla = (id: string, extra: Fila = {}) => ({
  id,
  codigo: "ABCDE",
  speaker_id: "p1",
  titulo: `Charla ${id}`,
  descripcion: "",
  estado: "publicada",
  empezo_en: "2026-12-01T10:00:00Z",
  termino_en: "2026-12-01T10:20:00Z",
  duracion_s: 1200,
  publicada_en: "2026-12-01T11:00:00Z",
  portada_url: null,
  creado_en: "2026-12-01T10:00:00Z",
  ...extra,
});
const filaSlide = (id: string, charla_id: string, orden: number, extra: Fila = {}) => ({
  id,
  charla_id,
  orden,
  titulo: `Slide ${id}`,
  idea: "Una idea",
  tipo: "concepto",
  tema: "Tema",
  html_base: "<p>base</p>",
  html_rica: null,
  t_ms: orden * 1000,
  ...extra,
});
const filaReel = (id: string, charla_id: string, n: number, extra: Fila = {}) => ({
  id,
  charla_id,
  orden: n,
  titulo: `Reel ${id}`,
  video_url: `https://x.test/${id}.mp4`,
  miniatura_url: null,
  formato: "camara",
  duracion_s: 15,
  estado: "publicado",
  t_inicio_ms: 0,
  t_fin_ms: 15000,
  creado_en: "2026-12-01T10:00:00Z",
  publicado_en: `2026-12-01T12:00:${String(n).padStart(2, "0")}Z`,
  ...extra,
});

const base = (): Tablas => ({
  perfiles: [perfil("p1", "Ana"), perfil("p2", "Beto")],
  charlas: [
    filaCharla("c1"),
    filaCharla("c2", { speaker_id: "p2", publicada_en: "2026-12-02T11:00:00Z", portada_url: "https://x.test/portada.jpg" }),
    filaCharla("c3", { estado: "terminada", publicada_en: null }),
  ],
  slides: [filaSlide("s2", "c1", 1), filaSlide("s1", "c1", 0, { titulo: "Primera" }), filaSlide("s3", "c2", 0)],
  reels: [
    filaReel("r1", "c1", 1),
    filaReel("r2", "c1", 2),
    filaReel("r3", "c2", 3),
    filaReel("r4", "c1", 4, { estado: "borrador" }),
    filaReel("r5", "c3", 5),
  ],
});

const real = (tablas: Tablas, demo: Fuente["demo"] = "nunca"): Fuente => ({ cliente: clienteSimulado(tablas).cliente, demo });

/* ------------------------------------------ tests ------------------------------------------ */

describe("reelsPublicados", () => {
  it("trae solo reels publicados de charlas publicadas, del más nuevo al más viejo, con charla y speaker", async () => {
    const p = await reelsPublicados({}, real(base()));
    expect(p.origen).toBe("supabase");
    expect(p.items.map((r) => r.id)).toEqual(["r3", "r2", "r1"]);
    expect(p.items[0].charla).toEqual({ id: "c2", titulo: "Charla c2" });
    expect(p.items[0].speaker?.nombre).toBe("Beto");
    expect(p.siguiente).toBeNull();
  });

  it("pagina: avisa desde dónde sigue y la última página no tiene siguiente", async () => {
    const t = base();
    // RLS no deja ver reels de charlas sin publicar: la base ya los filtra antes de paginar.
    t.reels = t.reels.filter((r) => r.id !== "r5");
    const f = real(t);
    const uno = await reelsPublicados({ cantidad: 2 }, f);
    expect(uno.items.map((r) => r.id)).toEqual(["r3", "r2"]);
    expect(uno.siguiente).toBe(2);
    const dos = await reelsPublicados({ cantidad: 2, desde: uno.siguiente!, origen: uno.origen }, f);
    expect(dos.items.map((r) => r.id)).toEqual(["r1"]);
    expect(dos.siguiente).toBeNull();
  });

  it("descarta la fila que no cumple el contrato sin romper la página", async () => {
    const t = base();
    t.reels.push({ id: "roto", charla_id: "c1", estado: "publicado", publicado_en: "2026-12-03T00:00:00Z" });
    const p = await reelsPublicados({}, real(t));
    expect(p.items.map((r) => r.id)).toEqual(["r3", "r2", "r1"]);
  });

  it("si las tablas no existen, en auto cae a los ejemplos y lo dice", async () => {
    const p = await reelsPublicados({}, real({}, "auto"));
    expect(p.origen).toBe("demo");
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items.every((r) => esIdDemo(r.id))).toBe(true);
  });

  it("si no hay nada publicado, en auto cae a los ejemplos; con demo apagado queda vacío", async () => {
    const vacias: Tablas = { perfiles: [], charlas: [], slides: [], reels: [] };
    expect((await reelsPublicados({}, real(vacias, "auto"))).origen).toBe("demo");
    const apagado = await reelsPublicados({}, real(vacias, "nunca"));
    expect(apagado).toEqual({ items: [], siguiente: null, origen: "supabase" });
    expect(await reelsPublicados({}, real({}, "nunca"))).toEqual({ items: [], siguiente: null, origen: "supabase" });
  });

  it("habiendo datos reales, auto no mezcla ejemplos", async () => {
    const p = await reelsPublicados({}, real(base(), "auto"));
    expect(p.origen).toBe("supabase");
    expect(p.items.some((r) => esIdDemo(r.id))).toBe(false);
  });

  it("«siempre» no toca la base y pagina los ejemplos", async () => {
    const { cliente, pedidos } = clienteSimulado(base());
    const uno = await reelsPublicados({ cantidad: 2 }, { cliente, demo: "siempre" });
    expect(pedidos).toEqual([]);
    expect(uno.origen).toBe("demo");
    expect(uno.siguiente).toBe(2);
    const dos = await reelsPublicados({ cantidad: 2, desde: 2, origen: "demo" }, { cliente, demo: "siempre" });
    expect(dos.items[0].id).toBe(reelsDemo()[2].id);
  });

  it("un feed que arrancó con ejemplos sigue con ejemplos aunque la base vuelva", async () => {
    const p = await reelsPublicados({ desde: 2, cantidad: 2, origen: "demo" }, real(base(), "auto"));
    expect(p.origen).toBe("demo");
  });

  it("sin cliente (sin claves): ejemplos en auto, vacío con demo apagado", async () => {
    expect((await reelsPublicados({}, { cliente: null, demo: "auto" })).origen).toBe("demo");
    expect((await reelsPublicados({}, { cliente: null, demo: "nunca" })).items).toEqual([]);
  });
});

describe("reelPublicado", () => {
  it("devuelve el reel con su charla; no devuelve borradores ni reels de charlas sin publicar", async () => {
    const f = real(base());
    expect((await reelPublicado("r1", f))?.charla.id).toBe("c1");
    expect(await reelPublicado("r4", f)).toBeNull();
    expect(await reelPublicado("r5", f)).toBeNull();
    expect(await reelPublicado("no-existe", f)).toBeNull();
  });

  it("los ids de ejemplo se resuelven sin base, salvo con demo apagado", async () => {
    const id = reelsDemo()[0].id;
    expect((await reelPublicado(id, { cliente: null, demo: "auto" }))?.id).toBe(id);
    expect(await reelPublicado(id, { cliente: null, demo: "nunca" })).toBeNull();
  });
});

describe("charlasPublicadas", () => {
  it("lista solo las publicadas, la más nueva primero, con speaker y cantidades", async () => {
    const l = await charlasPublicadas({}, real(base()));
    expect(l.origen).toBe("supabase");
    expect(l.items.map((c) => c.id)).toEqual(["c2", "c1"]);
    const c1 = l.items[1];
    expect(c1.speaker?.nombre).toBe("Ana");
    expect(c1.cantidadSlides).toBe(2);
    // r4 es borrador: no cuenta.
    expect(c1.cantidadReels).toBe(2);
  });

  it("portada: la imagen cargada; si no, el primer reel; si no, la primera slide", async () => {
    const t = base();
    t.charlas.push(filaCharla("c4", { publicada_en: "2026-11-01T00:00:00Z" }));
    t.slides.push(filaSlide("s9", "c4", 3, { titulo: "Tercera" }), filaSlide("s8", "c4", 0, { titulo: "Abre", tema: "Inicio" }));
    const l = await charlasPublicadas({}, real(t));
    const de = (id: string) => l.items.find((c) => c.id === id)!.portada;
    expect(de("c2")).toEqual({ tipo: "imagen", url: "https://x.test/portada.jpg" });
    expect(de("c1")).toEqual({ tipo: "video", url: "https://x.test/r1.mp4", miniatura: null });
    expect(de("c4")).toEqual({ tipo: "slide", titulo: "Abre", tema: "Inicio" });
  });

  it("cae a los ejemplos si la base falla o está vacía (auto) y queda vacía con demo apagado", async () => {
    expect((await charlasPublicadas({}, real({}, "auto"))).origen).toBe("demo");
    expect((await charlasPublicadas({}, real({ charlas: [] }, "auto"))).origen).toBe("demo");
    expect(await charlasPublicadas({}, real({}, "nunca"))).toEqual({ items: [], origen: "supabase" });
  });

  it("si falla una tabla secundaria no devuelve una lista a medias", async () => {
    const t = base();
    delete t.slides;
    expect(await charlasPublicadas({}, real(t, "nunca"))).toEqual({ items: [], origen: "supabase" });
  });
});

describe("charla", () => {
  it("trae la charla con slides en orden, reels publicados y speaker", async () => {
    const c = await charla("c1", real(base()));
    expect(c?.titulo).toBe("Charla c1");
    expect(c?.slides.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(c?.reels.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(c?.speaker?.nombre).toBe("Ana");
  });

  it("una charla sin publicar o inexistente no se ve", async () => {
    expect(await charla("c3", real(base()))).toBeNull();
    expect(await charla("nada", real(base()))).toBeNull();
    expect(await charla("c1", real({}, "auto"))).toBeNull();
  });

  it("las charlas de ejemplo traen slides del kit y se apagan con «nunca»", async () => {
    const lista = await charlasPublicadas({}, { cliente: null, demo: "siempre" });
    const c = await charla(lista.items[0].id, { cliente: null, demo: "auto" });
    expect(c?.slides.length).toBeGreaterThan(0);
    expect(c?.slides.every((s) => s.html_rica?.includes("lg-kit"))).toBe(true);
    expect(c?.slides.length).toBe(lista.items[0].cantidadSlides);
    expect(await charla(lista.items[0].id, { cliente: null, demo: "nunca" })).toBeNull();
  });
});

describe("perfilSpeaker", () => {
  it("devuelve el perfil público o null", async () => {
    expect((await perfilSpeaker("p2", real(base())))?.nombre).toBe("Beto");
    expect(await perfilSpeaker("p9", real(base()))).toBeNull();
    expect(await perfilSpeaker("p1", real({}))).toBeNull();
  });
});

describe("modoDemo", () => {
  it("auto por defecto; solo acepta los tres valores", () => {
    expect(modoDemo(undefined)).toBe("auto");
    expect(modoDemo("nunca")).toBe("nunca");
    expect(modoDemo("siempre")).toBe("siempre");
    expect(modoDemo("cualquiera")).toBe("auto");
  });
});
