import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { COOKIE_SESION, verificarSesion } from "@/server/sesion";

const SECRETO = "secreto-de-prueba-del-proxy-0123456789-abcdefghij";
const LLAVE = "llave-del-estudio-1234";

describe("proxy: la llave se limpia y motor=v2 se conserva, sin dar permisos", () => {
  beforeAll(() => {
    vi.stubEnv("LIVEGUIDE_SESSION_SECRET", SECRETO);
    vi.stubEnv("LIVEGUIDE_STUDIO_KEY", LLAVE);
  });
  afterAll(() => vi.unstubAllEnvs());

  const rolDe = async (res: Response) => {
    const cookie = res.headers.get("set-cookie") ?? "";
    const token = cookie.match(new RegExp(`${COOKIE_SESION}=([^;]+)`))?.[1];
    return (await verificarSesion(SECRETO, token))?.rol ?? null;
  };

  it("con llave en /vivo?motor=v2: redirige sin la llave, conserva motor=v2 y entrega rol de estudio", async () => {
    const { proxy } = await import("@/proxy");
    const res = await proxy(new NextRequest(`http://localhost:3301/vivo?motor=v2&llave=${LLAVE}`));
    expect(res.status).toBe(303);
    const destino = new URL(res.headers.get("location")!);
    expect(destino.pathname).toBe("/vivo");
    expect(destino.searchParams.get("motor")).toBe("v2");
    expect(destino.searchParams.has("llave")).toBe(false);
    expect(await rolDe(res)).toBe("e");
  });

  it("el flag solo no da permisos: /vivo?motor=v2 sin llave queda como público", async () => {
    const { proxy } = await import("@/proxy");
    const res = await proxy(new NextRequest("http://localhost:3301/vivo?motor=v2"));
    expect(res.status).toBe(200);
    expect(await rolDe(res)).toBe("p");
  });
});
