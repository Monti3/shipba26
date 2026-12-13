import { beforeEach, describe, expect, it } from "vitest";
import { leerEnvServidor, type EnvServidor } from "@/env/servidor";
import { esOrigenPropio, evaluarPedido, ipDe, POLITICAS, type Veredicto } from "@/server/guardia";
import { firmarSesion, type Rol } from "@/server/sesion";
import { LimitadorTasa } from "@/server/tasa";

const SECRETO = "un-secreto-de-prueba-bien-largo-de-48-caracteres!";
const HOST = "liveguide.vercel.app";

const env = (extra: Record<string, string> = {}): EnvServidor =>
  leerEnvServidor({ NODE_ENV: "production", LIVEGUIDE_SESSION_SECRET: SECRETO, ...extra });

function cabeceras(extra: Record<string, string | null> = {}) {
  const h = new Headers({
    host: HOST,
    origin: `https://${HOST}`,
    "sec-fetch-site": "same-origin",
    "content-length": "200",
    "x-real-ip": "1.2.3.4",
  });
  for (const [k, v] of Object.entries(extra)) {
    if (v === null) h.delete(k);
    else h.set(k, v);
  }
  return h;
}

describe("guardia de /api", () => {
  let tasa: LimitadorTasa;
  const ahora = 1_800_000_000_000;
  const token = async (rol: Rol = "e", sid?: string) => (await firmarSesion(SECRETO, { rol, sid }, ahora)).token;
  const pedir = async (
    ruta: string,
    opciones: {
      headers?: Record<string, string | null>;
      token?: string;
      env?: EnvServidor;
      metodo?: string;
      en?: number;
      medirCuerpo?: () => Promise<number>;
    } = {},
  ): Promise<Veredicto> =>
    evaluarPedido(
      {
        metodo: opciones.metodo ?? "POST",
        ruta,
        headers: cabeceras(opciones.headers),
        token: opciones.token,
        medirCuerpo: opciones.medirCuerpo,
      },
      { env: opciones.env ?? env(), tasa, ahora: opciones.en ?? ahora },
    );
  const codigo = (v: Veredicto) => (v.ok ? "ok" : `${v.estado}:${v.codigo}`);

  beforeEach(() => {
    tasa = new LimitadorTasa();
  });

  it("deja pasar un pedido de la propia app con sesión válida", async () => {
    const v = await pedir("/api/decidir", { token: await token() });
    expect(v).toMatchObject({ ok: true, sesion: { rol: "e" } });
  });

  describe("origen", () => {
    it("rechaza otro sitio, sin origen, origen «null» (iframe aislado) y cross-site", async () => {
      const t = await token();
      const casos: Record<string, string | null>[] = [
        { origin: "https://malo.example" },
        { origin: null, referer: null },
        { origin: "null" },
        { "sec-fetch-site": "cross-site" },
        { "sec-fetch-site": "same-site" },
        { origin: `https://${HOST}.malo.example` },
      ];
      for (const headers of casos) {
        expect(codigo(await pedir("/api/artista", { token: t, headers }))).toBe("403:origen");
      }
    });

    it("acepta el Referer cuando no hay Origin, el host reenviado y los orígenes extra", async () => {
      const t = await token();
      expect(codigo(await pedir("/api/decidir", { token: t, headers: { origin: null, referer: `https://${HOST}/vivo` } }))).toBe("ok");
      expect(
        codigo(await pedir("/api/decidir", { token: t, headers: { host: "interno:3000", "x-forwarded-host": HOST } })),
      ).toBe("ok");
      const conExtra = env({ LIVEGUIDE_ALLOWED_ORIGINS: "https://liveguide.app/, https://otro.app" });
      expect(codigo(await pedir("/api/decidir", { token: t, env: conExtra, headers: { origin: "https://liveguide.app" } }))).toBe("ok");
    });

    it("un curl sin headers de navegador no pasa aunque tenga un token robado", async () => {
      const v = await pedir("/api/artista", { token: await token(), headers: { origin: null, "sec-fetch-site": null } });
      expect(codigo(v)).toBe("403:origen");
    });

    it("esOrigenPropio compara host exacto, no prefijos", () => {
      expect(esOrigenPropio(new Headers({ host: "a.com", origin: "https://a.com" }))).toBe(true);
      expect(esOrigenPropio(new Headers({ host: "a.com", origin: "https://a.com:8443" }))).toBe(false);
      expect(esOrigenPropio(new Headers({ host: "a.com", origin: "no es una url" }))).toBe(false);
    });
  });

  describe("tamaño del cuerpo", () => {
    it("exige Content-Length y corta lo que pasa del máximo de cada ruta", async () => {
      const t = await token();
      expect(codigo(await pedir("/api/decidir", { token: t, headers: { "content-length": null } }))).toBe("411:sin_largo");
      expect(codigo(await pedir("/api/decidir", { token: t, headers: { "content-length": "-5" } }))).toBe("411:sin_largo");
      const max = POLITICAS["/api/decidir"].maxCuerpo;
      expect(codigo(await pedir("/api/decidir", { token: t, headers: { "content-length": String(max) } }))).toBe("ok");
      expect(codigo(await pedir("/api/decidir", { token: t, headers: { "content-length": String(max + 1) } }))).toBe("413:cuerpo_grande");
      // Sin Content-Length pero con forma de medir el cuerpo (envío por tramos): vale lo medido.
      const sinLargo = { "content-length": null };
      expect(codigo(await pedir("/api/decidir", { token: t, headers: sinLargo, medirCuerpo: async () => 500 }))).toBe("ok");
      expect(codigo(await pedir("/api/decidir", { token: t, headers: sinLargo, medirCuerpo: async () => max + 1 }))).toBe(
        "413:cuerpo_grande",
      );
      // El mismo tamaño que no entra en /api/decidir sí entra en /api/transcribir (audio).
      expect(codigo(await pedir("/api/transcribir", { token: t, headers: { "content-length": String(5_000_000) } }))).toBe("ok");
      // La voz en vivo manda tramos chicos: un archivo entero no entra por ahí.
      expect(codigo(await pedir("/api/transcribir/vivo", { token: t, headers: { "content-length": String(300_000) } }))).toBe("ok");
      expect(codigo(await pedir("/api/transcribir/vivo", { token: t, headers: { "content-length": String(5_000_000) } }))).toBe(
        "413:cuerpo_grande",
      );
    });
  });

  describe("token de sesión", () => {
    it("sin token, con token trucho o vencido: 401", async () => {
      expect(codigo(await pedir("/api/artista"))).toBe("401:sesion");
      expect(codigo(await pedir("/api/artista", { token: "v1.e.aaaaaaaaaaaa.9999999999.firma" }))).toBe("401:sesion");
      const otro = (await firmarSesion("otro-secreto-distinto-de-mas-de-32-caracteres", { rol: "e" }, ahora)).token;
      expect(codigo(await pedir("/api/artista", { token: otro }))).toBe("401:sesion");
      const viejo = await token();
      expect(codigo(await pedir("/api/artista", { token: viejo, en: ahora + 13 * 3600_000 }))).toBe("401:sesion");
    });

    it("no se puede subir de rol editando el token", async () => {
      const publico = await token("p");
      expect(codigo(await pedir("/api/artista", { token: publico.replace("v1.p.", "v1.e.") }))).toBe("401:sesion");
    });

    it("las rutas de IA piden rol estudio; el registro acepta al público", async () => {
      const publico = await token("p");
      for (const ruta of ["/api/decidir", "/api/artista", "/api/transcribir", "/api/transcribir/vivo"]) {
        expect(codigo(await pedir(ruta, { token: publico }))).toBe("403:llave");
      }
      expect(codigo(await pedir("/api/registro", { token: publico }))).toBe("ok");
    });

    it("en desarrollo sin secreto no pide token, pero sigue pidiendo origen propio", async () => {
      const dev = leerEnvServidor({ NODE_ENV: "development" });
      expect(await pedir("/api/artista", { env: dev })).toEqual({ ok: true, sesion: null });
      expect(codigo(await pedir("/api/artista", { env: dev, headers: { origin: "https://malo.example" } }))).toBe("403:origen");
    });
  });

  describe("límite de tasa", () => {
    it("corta por sesión al pasar el límite por minuto y vuelve al minuto siguiente", async () => {
      const t = await token();
      const limite = 12;
      for (let i = 0; i < limite; i++) expect(codigo(await pedir("/api/artista", { token: t }))).toBe("ok");
      const v = await pedir("/api/artista", { token: t });
      expect(v).toMatchObject({ ok: false, estado: 429, codigo: "tasa" });
      expect(!v.ok && v.reintentarEnS).toBeGreaterThan(0);
      expect(codigo(await pedir("/api/artista", { token: t, en: ahora + 61_000 }))).toBe("ok");
    });

    it("una sesión que se pasa no frena a otra desde otra IP", async () => {
      const a = await token("e", "sesion-aaaa");
      const b = await token("e", "sesion-bbbb");
      for (let i = 0; i < 13; i++) await pedir("/api/artista", { token: a });
      expect(codigo(await pedir("/api/artista", { token: a }))).toBe("429:tasa");
      expect(codigo(await pedir("/api/artista", { token: b, headers: { "x-real-ip": "5.6.7.8" } }))).toBe("ok");
    });

    it("cambiar de sesión no alcanza: la IP tiene su propio techo (el doble)", async () => {
      let pasaron = 0;
      for (let i = 0; i < 40; i++) {
        const v = await pedir("/api/artista", { token: await token("e", `sesion-${String(i).padStart(4, "0")}`) });
        if (v.ok) pasaron++;
      }
      expect(pasaron).toBe(24);
    });

    it("cambiar de IP y de sesión tampoco: hay un techo global por instancia (cuatro veces)", async () => {
      let pasaron = 0;
      for (let i = 0; i < 100; i++) {
        const v = await pedir("/api/artista", {
          token: await token("e", `sesion-${String(i).padStart(4, "0")}`),
          headers: { "x-real-ip": `10.0.0.${i}` },
        });
        if (v.ok) pasaron++;
      }
      expect(pasaron).toBe(48);
    });

    it("el artista también tiene tope por hora", async () => {
      const t = await token();
      const e = env({ LIVEGUIDE_RL_ARTISTA_HORA: "15" });
      let pasaron = 0;
      for (let minuto = 0; minuto < 3; minuto++) {
        for (let i = 0; i < 10; i++) {
          if ((await pedir("/api/artista", { token: t, env: e, en: ahora + minuto * 61_000 })).ok) pasaron++;
        }
      }
      expect(pasaron).toBe(15);
    });

    it("los límites se pueden ajustar por variable de entorno", async () => {
      const t = await token();
      const e = env({ LIVEGUIDE_RL_DECIDIR_MIN: "2" });
      expect(codigo(await pedir("/api/decidir", { token: t, env: e }))).toBe("ok");
      expect(codigo(await pedir("/api/decidir", { token: t, env: e }))).toBe("ok");
      expect(codigo(await pedir("/api/decidir", { token: t, env: e }))).toBe("429:tasa");
    });

    it("los pedidos rechazados antes (origen, sesión) no gastan el cupo de nadie", async () => {
      for (let i = 0; i < 50; i++) await pedir("/api/artista", { headers: { origin: "https://malo.example" } });
      for (let i = 0; i < 50; i++) await pedir("/api/artista");
      expect(codigo(await pedir("/api/artista", { token: await token() }))).toBe("ok");
    });
  });

  it("token de ElevenLabs en vivo: solo estudio, límite propio y apagable con el corte de emergencia", async () => {
    const ruta = "/api/transcribir/token";
    expect(codigo(await pedir(ruta, { token: await token("p") }))).toBe("403:llave");
    expect(codigo(await pedir(ruta))).toBe("401:sesion");
    const t = await token("e", "sid-token");
    for (let i = 0; i < 10; i++) expect(codigo(await pedir(ruta, { token: t }))).toBe("ok");
    expect(codigo(await pedir(ruta, { token: t }))).toBe("429:tasa");
    expect(codigo(await pedir(ruta, { token: t, env: env({ LIVEGUIDE_IA_APAGADA: "1" }) }))).toBe("503:ia_apagada");
    expect(POLITICAS[ruta].maxCuerpo).toBeLessThanOrEqual(4096);
  });

  it("el corte de emergencia apaga las rutas de IA y deja el registro", async () => {
    const apagada = env({ LIVEGUIDE_IA_APAGADA: "1" });
    const t = await token();
    for (const ruta of ["/api/decidir", "/api/artista", "/api/transcribir"]) {
      expect(codigo(await pedir(ruta, { token: t, env: apagada }))).toBe("503:ia_apagada");
    }
    expect(codigo(await pedir("/api/registro", { token: t, env: apagada }))).toBe("ok");
  });

  it("una ruta de API nueva sin política propia queda protegida igual", async () => {
    expect(codigo(await pedir("/api/algo-nuevo"))).toBe("401:sesion");
    expect(codigo(await pedir("/api/algo-nuevo", { token: await token("p") }))).toBe("ok");
    expect(codigo(await pedir("/api/algo-nuevo", { token: await token("p"), headers: { "content-length": "2000000" } }))).toBe(
      "413:cuerpo_grande",
    );
  });

  it("las lecturas (GET) pasan sin token pero con tope por IP", async () => {
    expect(codigo(await pedir("/api/decidir", { metodo: "GET", headers: { origin: null } }))).toBe("ok");
    for (let i = 0; i < 120; i++) await pedir("/api/decidir", { metodo: "GET" });
    expect(codigo(await pedir("/api/decidir", { metodo: "GET" }))).toBe("429:tasa");
  });

  it("ipDe prefiere la IP que pone la plataforma", () => {
    expect(ipDe(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }))).toBe("1.1.1.1");
    expect(ipDe(new Headers({ "x-forwarded-for": "2.2.2.2, 10.0.0.1" }))).toBe("2.2.2.2");
    expect(ipDe(new Headers())).toBe("desconocida");
  });
});
