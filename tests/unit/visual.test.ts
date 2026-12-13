import { test, expect, vi, afterEach } from "vitest";
import {
  inicioVisual,
  FotoVisual,
  Mapa,
  conEvidencia,
  faseEn,
  posicionBiela,
  type Intencion,
} from "@/core/dominio/visual";
import { aplicarOrden, reducirVisual } from "@/core/sesion/visual";
import { Director } from "@/lib/director";
import { BRIEF_POR_DEFECTO } from "@/lib/brief";
import { aplicarLectura, lienzoVacio, actualizarRica, LecturaSchema } from "@/lib/lienzo";
import { ESQUEMA_LECTURA, ESQUEMA_VISUAL } from "@/lib/prompts";
const orden = (accion: Intencion["accion"], valor: number | null = null): Intencion => ({
  accion,
  evidencia: "ese cambio",
  certeza: 0.91,
  valor,
});
const lectura = LecturaSchema.parse({
  tema: "Chip",
  tipo: "mecanismo",
  accion: "nueva",
  titulo: "Transistor",
  idea: "Canal abierto",
  puntos: [],
  dato: null,
  confianza: 0.91,
  visual_rico: true,
  visual_idea: "Abrir canal",
});
test("una ampliación cierra el flujo sin reescribir HTML ni cambiar slide", () => {
  const a = aplicarLectura(lienzoVacio(), lectura, 4000, "abrir");
  const b = aplicarLectura(
    actualizarRica(a.estado, "s1", { estado: "lista", html: "abierto" }),
    { ...lectura, accion: "ampliar", visual_idea: "cerrar" },
    8000,
    "cerrar",
  );
  expect(b.pedirRica).toBeNull();
  expect(b.estado.slides.s1.rica.html).toBe("abierto");
  const f = aplicarOrden(inicioVisual(), orden("abrir"), 4000);
  const g = aplicarOrden(f, orden("cerrar"), 8000);
  expect(g).toMatchObject({ plano: "canal", abierto: false, rev: 2 });
  expect(aplicarOrden(g, orden("cerrar"), 9000)).toBe(g);
  expect(aplicarOrden(g, orden("abrir"), 10000).abierto).toBe(true);
});
test("descarta órdenes viejas, sin evidencia o malformadas", () => {
  const ev = { tipo: "lectura" as const, seq: 1, epoch: 0, nueva: false, orden: orden("cerrar"), nuevo: "ese cambio" };
  const a = reducirVisual({ seq: 0, foto: inicioVisual() }, ev, 32);
  expect(reducirVisual(a, ev, 40)).toBe(a);
  const b = reducirVisual(a, { tipo: "inicio" }, 60);
  expect(reducirVisual(b, ev, 80)).toBe(b);
  expect(conEvidencia(ev.orden, "todavía no")).toBeNull();
  expect(conEvidencia({ ...ev.orden, certeza: 0.4 }, ev.nuevo)).toBeNull();
  expect(LecturaSchema.parse({ ...lectura, visual: { accion: "script" } }).visual).toBeNull();
  expect(ESQUEMA_LECTURA.required).not.toContain("visual");
  expect(ESQUEMA_VISUAL.required).toContain("visual");
  expect(FotoVisual.safeParse({ ...a.foto, radio: 9000 }).success).toBe(false);
});
test("el perno recorre una vuelta sin estirar la biela", () => {
  const xs = Array.from({ length: 360 }, (_, i) => {
    const { x, y, piston } = posicionBiela((i * Math.PI) / 180, 0.7);
    expect(Math.hypot(x - piston, y)).toBeCloseTo(3, 9);
    return piston;
  });
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1.4);
  const a = aplicarOrden(inicioVisual(), orden("mecanismo"), 1000);
  const b = aplicarOrden(a, orden("detener"), 2000);
  const c = aplicarOrden(b, orden("invertir"), 3000);
  expect(faseEn(b, 3000)).toBeCloseTo(faseEn(a, 2000));
  expect(faseEn(c, 3100)).toBeLessThan(faseEn(b, 3000));
  expect(aplicarOrden(c, orden("radio", 4), 4000)).toBe(c);
});
test("grafo limitado y comparable, sin coordenadas ni HTML", () => {
  const mapa = {
    relacion: "red",
    objetos: ["Banco", "Cuenta"].map((nombre) => ({ nombre, forma: "moneda", cantidad: null })),
    enlaces: [[0, 1]],
    unidad: null,
    foco: 1,
  };
  expect(Mapa.safeParse(mapa).success).toBe(true);
  for (const v of [
    { enlaces: [[1, 1]] },
    { enlaces: [[0, 9]] },
    { relacion: "magnitudes" },
    { unidad: "<script>" },
    { foco: 8 },
    { x: 200 },
  ]) {
    expect(Mapa.safeParse({ ...mapa, ...v }).success).toBe(false);
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("un final corto sale por silencio, se reintenta solo una vez y se deduplica", async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("red"))
    .mockResolvedValue({ ok: true, json: async () => ({ lectura }) });
  vi.stubGlobal("fetch", fetcher);
  const aplicar = vi.fn();
  const d = new Director({
    modo: () => "claude",
    escena: () => inicioVisual(),
    brief: () => BRIEF_POR_DEFECTO,
    lienzo: lienzoVacio,
    aplicar,
    alMedir: vi.fn(),
    alLog: vi.fn(),
  });
  const s = { sessionId: "s", id: "a", text: "abrir", final: true, startMs: 0, endMs: 350 };
  d.recibir(s);
  d.recibir(s);
  await vi.advanceTimersByTimeAsync(3000);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(aplicar).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).nuevo).toBe("abrir");
  d.recibir({ ...s, id: "b", text: "cerrar" });
  d.reiniciar();
  await vi.advanceTimersByTimeAsync(800);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
test("resiste la cita truncada de una negación y la inversión del orden", () => {
  expect(conEvidencia({ ...orden("cerrar"), evidencia: "cierres" }, "no la cierres")).toBeNull();
  const cerrado = aplicarOrden(inicioVisual(), orden("cerrar"), 60);
  expect(cerrado.abierto).toBe(false);
  expect(aplicarOrden(cerrado, orden("abrir"), 120).abierto).toBe(true);
  expect(FotoVisual.safeParse({ ...cerrado, plano: "mapa" }).success).toBe(false);
});
