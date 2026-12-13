import type { Page, Route } from "@playwright/test";

/**
 * Supabase Auth + PostgREST + Storage de mentira, en memoria, para probar cuentas y charlas
 * guardadas sin tocar la base real. Imita lo justo del contrato de docs/datos.md, incluida la
 * parte de RLS que importa en los tests (solo el dueño escribe; lo ajeno sin publicar no se ve).
 *
 * Registrar DESPUÉS de `simularSupabase` (apoyo.ts): la última ruta registrada gana.
 */

type Fila = Record<string, unknown>;
type Usuario = { id: string; email: string; clave: string; meta: Fila };

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
  "access-control-expose-headers": "content-range, x-total-count",
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** JWT con forma válida (supabase-js y realtime-js leen `exp` y `sub`); la firma no se verifica. */
const jwt = (u: Usuario) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, role: "authenticated", email: u.email, exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`;

function quienEs(ruta: Route): string | null {
  const token = (ruta.request().headers()["authorization"] ?? "").replace(/^Bearer\s+/i, "");
  try {
    const cuerpo = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: string; role?: string };
    return cuerpo.role === "authenticated" ? (cuerpo.sub ?? null) : null;
  } catch {
    return null;
  }
}

/** supabase-js sube los Blob como multipart/form-data: se saca el archivo (la parte con Content-Type). */
function archivoDeMultipart(crudo: Buffer, contentType: string): { tipo: string; cuerpo: Buffer } {
  const limite = /boundary=([^;]+)/.exec(contentType)?.[1];
  if (!limite) return { tipo: contentType, cuerpo: crudo };
  const marca = Buffer.from(`--${limite}`);
  for (let i = crudo.indexOf(marca); i !== -1; ) {
    const sig = crudo.indexOf(marca, i + marca.length);
    if (sig === -1) break;
    const parte = crudo.subarray(i + marca.length + 2, sig - 2);
    const corte = parte.indexOf("\r\n\r\n");
    const cabecera = parte.subarray(0, corte).toString("utf8");
    const tipo = /content-type:\s*([^\r\n]+)/i.exec(cabecera)?.[1];
    if (tipo) return { tipo, cuerpo: Buffer.from(parte.subarray(corte + 4)) };
    i = sig;
  }
  return { tipo: contentType, cuerpo: crudo };
}

let serie = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++serie).padStart(12, "0")}`;

export type BaseFalsa = Awaited<ReturnType<typeof simularCuentas>>;

export async function simularCuentas(page: Page, opciones: { confirmarMail?: boolean } = {}) {
  const usuarios: Usuario[] = [];
  const tablas: Record<string, Fila[]> = { perfiles: [], charlas: [], slides: [], reels: [] };
  const clips = new Map<string, { tipo: string; bytes: number; cuerpo: Buffer }>();
  const pedidos: string[] = [];

  const responder = (ruta: Route, status: number, cuerpo?: unknown) =>
    ruta.fulfill({ status, headers: { ...CORS, "content-type": "application/json" }, body: cuerpo === undefined ? "" : JSON.stringify(cuerpo) });

  const usuarioPublico = (u: Usuario) => ({
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    email_confirmed_at: "2026-12-13T12:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: u.meta,
    identities: [{ id: u.id, user_id: u.id, provider: "email", identity_data: { email: u.email } }],
    created_at: "2026-12-13T12:00:00Z",
    updated_at: "2026-12-13T12:00:00Z",
  });
  const sesion = (u: Usuario) => ({
    access_token: jwt(u),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresco-${u.id}`,
    user: usuarioPublico(u),
  });

  /** Lo que haría el trigger `al_crear_usuario`. */
  function crearUsuario(email: string, clave: string, meta: Fila = {}): Usuario {
    const u: Usuario = { id: uuid(), email, clave, meta };
    usuarios.push(u);
    tablas.perfiles.push({
      id: u.id,
      nombre: (typeof meta.nombre === "string" && meta.nombre.trim()) || email.split("@")[0],
      rol: meta.rol === "speaker" ? "speaker" : "oyente",
      avatar_url: null,
      creado_en: new Date().toISOString(),
    });
    return u;
  }

  /* ---------------- Auth ---------------- */
  await page.route(/supabase\.co\/auth\/v1\//, async (ruta) => {
    const req = ruta.request();
    if (req.method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const fin = url.pathname.replace(/^.*\/auth\/v1\//, "");
    pedidos.push(`auth ${req.method()} ${fin}`);
    const cuerpo = (req.postDataJSON() ?? {}) as { email?: string; password?: string; data?: Fila; refresh_token?: string };
    if (fin === "signup") {
      if (usuarios.some((u) => u.email === cuerpo.email)) return responder(ruta, 422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      if ((cuerpo.password ?? "").length < 6) return responder(ruta, 422, { code: 422, error_code: "weak_password", msg: "Password should be at least 6 characters." });
      const u = crearUsuario(cuerpo.email ?? "", cuerpo.password ?? "", cuerpo.data ?? {});
      return responder(ruta, 200, opciones.confirmarMail ? usuarioPublico(u) : sesion(u));
    }
    if (fin === "token") {
      const u =
        url.searchParams.get("grant_type") === "refresh_token"
          ? usuarios.find((x) => `refresco-${x.id}` === cuerpo.refresh_token)
          : usuarios.find((x) => x.email === cuerpo.email && x.clave === cuerpo.password);
      return u ? responder(ruta, 200, sesion(u)) : responder(ruta, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (fin === "user") {
      const u = usuarios.find((x) => x.id === quienEs(ruta));
      return u ? responder(ruta, 200, usuarioPublico(u)) : responder(ruta, 401, { code: 401, msg: "No autorizado" });
    }
    if (fin.startsWith("logout")) return ruta.fulfill({ status: 204, headers: CORS });
    return responder(ruta, 404, { msg: `auth falso: no implementa ${fin}` });
  });

  /* ---------------- PostgREST ---------------- */
  const charlaDe = (tabla: string, f: Fila) => (tabla === "charlas" ? f : tablas.charlas.find((c) => c.id === f.charla_id));
  /** RLS: ¿esta fila se puede leer? */
  function visible(tabla: string, f: Fila, yo: string | null): boolean {
    if (tabla === "perfiles") return true;
    const c = charlaDe(tabla, f);
    if (!c) return false;
    if (yo && c.speaker_id === yo) return true;
    return c.estado === "publicada" && (tabla !== "reels" || f.estado === "publicado");
  }
  /** RLS: ¿esta fila se puede escribir? */
  function propia(tabla: string, f: Fila, yo: string | null): boolean {
    if (!yo) return false;
    if (tabla === "perfiles") return f.id === yo;
    return charlaDe(tabla, f)?.speaker_id === yo;
  }
  const POR_DEFECTO: Record<string, () => Fila> = {
    charlas: () => ({ titulo: null, descripcion: null, estado: "en_vivo", empezo_en: null, termino_en: null, duracion_s: null, publicada_en: null, portada_url: null, paleta: null }),
    slides: () => ({ orden: 0, titulo: null, idea: null, tipo: null, tema: null, html_base: null, html_rica: null, t_ms: null }),
    reels: () => ({ orden: 0, titulo: null, video_url: null, miniatura_url: null, formato: "camara", duracion_s: null, estado: "borrador", t_inicio_ms: null, t_fin_ms: null, publicado_en: null }),
  };

  function filtrar(filas: Fila[], params: URLSearchParams): Fila[] {
    let salida = filas;
    for (const [col, expr] of params) {
      if (["select", "order", "on_conflict", "limit", "offset", "columns"].includes(col)) continue;
      const [op, ...resto] = expr.split(".");
      const valor = resto.join(".");
      if (op === "eq") salida = salida.filter((f) => String(f[col]) === valor);
      else if (op === "in") {
        const lista = valor.replace(/^\(|\)$/g, "").split(",").map((v) => v.replace(/^"|"$/g, ""));
        salida = salida.filter((f) => lista.includes(String(f[col])));
      } else throw new Error(`postgrest falso: no implementa el filtro ${col}=${expr}`);
    }
    const orden = params.get("order");
    if (orden) {
      const [col, dir] = orden.split(".");
      salida = [...salida].sort((a, b) => (a[col]! < b[col]! ? -1 : a[col]! > b[col]! ? 1 : 0) * (dir === "desc" ? -1 : 1));
    }
    return salida;
  }
  function proyectar(f: Fila, select: string | null): Fila {
    if (!select || select === "*") return f;
    return Object.fromEntries(select.split(",").map((c) => c.trim()).map((c) => [c, f[c]]));
  }

  /** Lo que hace la función SQL `publicar_charla` / `despublicar_charla`. */
  function rpc(nombre: string, args: Fila, yo: string | null): { status: number; cuerpo: unknown } {
    const c = tablas.charlas.find((x) => x.id === args.charla && x.speaker_id === yo);
    if (!yo || !c) return { status: 403, cuerpo: { code: "42501", message: "No existe esa charla o no es tuya" } };
    const ahora = new Date().toISOString();
    const suyos = tablas.reels.filter((r) => r.charla_id === c.id);
    if (nombre === "publicar_charla") {
      Object.assign(c, { estado: "publicada", publicada_en: c.publicada_en ?? ahora, termino_en: c.termino_en ?? ahora });
      c.portada_url ??= suyos.find((r) => (r.estado === "aprobado" || r.estado === "publicado") && r.miniatura_url)?.miniatura_url ?? null;
      suyos.filter((r) => r.estado === "aprobado").forEach((r) => Object.assign(r, { estado: "publicado", publicado_en: ahora }));
      return { status: 200, cuerpo: c };
    }
    if (nombre === "despublicar_charla") {
      Object.assign(c, { estado: "terminada", publicada_en: null });
      suyos.filter((r) => r.estado === "publicado").forEach((r) => Object.assign(r, { estado: "aprobado", publicado_en: null }));
      return { status: 200, cuerpo: c };
    }
    return { status: 404, cuerpo: { message: `rpc falso: no existe ${nombre}` } };
  }

  await page.route(/supabase\.co\/rest\/v1\//, async (ruta) => {
    const req = ruta.request();
    if (req.method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const recurso = url.pathname.replace(/^.*\/rest\/v1\//, "");
    const yo = quienEs(ruta);
    const cabeceras = req.headers();
    const prefiere = cabeceras["prefer"] ?? "";
    pedidos.push(`rest ${req.method()} ${recurso}${url.search}`);

    if (recurso.startsWith("rpc/")) {
      const r = rpc(recurso.slice(4), (req.postDataJSON() ?? {}) as Fila, yo);
      return responder(ruta, r.status, r.cuerpo);
    }
    const filas = tablas[recurso];
    if (!filas) return responder(ruta, 404, { code: "PGRST205", message: `Could not find the table 'public.${recurso}' in the schema cache` });
    const unico = (cabeceras["accept"] ?? "").includes("vnd.pgrst.object");
    const devolver = (lista: Fila[], status = 200) => {
      const salida = lista.map((f) => proyectar(f, url.searchParams.get("select")));
      if (!unico) return responder(ruta, status, salida);
      return salida.length === 1 ? responder(ruta, status, salida[0]) : responder(ruta, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
    };

    try {
      if (req.method() === "GET") return devolver(filtrar(filas.filter((f) => visible(recurso, f, yo)), url.searchParams));

      if (req.method() === "POST") {
        const cuerpo = req.postDataJSON() as Fila | Fila[];
        const nuevas = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
        const guardadas: Fila[] = [];
        for (const n of nuevas) {
          const fila: Fila = { id: uuid(), creado_en: new Date().toISOString(), ...POR_DEFECTO[recurso]?.(), ...n };
          if (!propia(recurso, fila, yo)) return responder(ruta, 403, { code: "42501", message: `new row violates row-level security policy for table "${recurso}"` });
          if (recurso === "charlas" && filas.some((f) => f.codigo === fila.codigo && f.id !== fila.id))
            return responder(ruta, 409, { code: "23505", message: 'duplicate key value violates unique constraint "charlas_codigo_key"' });
          const previa = filas.find((f) => f.id === fila.id);
          if (previa && !prefiere.includes("merge-duplicates")) return responder(ruta, 409, { code: "23505", message: "duplicate key value violates unique constraint" });
          // Un upsert pisa solo las columnas que manda.
          if (previa) Object.assign(previa, n);
          else filas.push(fila);
          guardadas.push(previa ?? fila);
        }
        return prefiere.includes("return=representation") ? devolver(guardadas, 201) : responder(ruta, 201);
      }

      if (req.method() === "PATCH" || req.method() === "DELETE") {
        const tocadas = filtrar(filas.filter((f) => propia(recurso, f, yo)), url.searchParams);
        if (req.method() === "PATCH") tocadas.forEach((f) => Object.assign(f, req.postDataJSON() as Fila));
        else {
          for (const f of tocadas) filas.splice(filas.indexOf(f), 1);
          // on delete cascade
          if (recurso === "charlas") for (const t of ["slides", "reels"]) tablas[t] = tablas[t].filter((x) => !tocadas.some((c) => c.id === x.charla_id));
        }
        return prefiere.includes("return=representation") ? devolver(tocadas) : responder(ruta, 204);
      }
    } catch (e) {
      return responder(ruta, 400, { message: (e as Error).message });
    }
    return responder(ruta, 405, { message: "método no soportado" });
  });

  /* ---------------- Storage ---------------- */
  await page.route(/supabase\.co\/storage\/v1\//, async (ruta) => {
    const req = ruta.request();
    if (req.method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const camino = decodeURIComponent(url.pathname.replace(/^.*\/storage\/v1\/object\//, ""));
    pedidos.push(`storage ${req.method()} ${camino}`);
    if (req.method() === "GET") {
      const dentro = camino.replace(/^public\/clips\//, "");
      if (!clips.has(dentro)) return ruta.fulfill({ status: 404, headers: CORS });
      const clip = clips.get(dentro)!;
      // Se devuelve lo mismo que se subió: en la revisión los reels y sus miniaturas se ven de verdad.
      return ruta.fulfill({ status: 200, headers: { ...CORS, "content-type": clip.tipo || "application/octet-stream" }, body: clip.cuerpo });
    }
    if (req.method() === "POST" && camino.startsWith("clips/")) {
      const dentro = camino.slice("clips/".length);
      const carpeta = dentro.split("/")[0];
      const yo = quienEs(ruta);
      // Políticas del bucket: la carpeta de una charla propia, o la del código de sala (modo demo).
      const demo = /^[A-Z]{5}$/.test(carpeta) && /\.(mp4|webm)$/.test(dentro);
      const mia = Boolean(yo) && tablas.charlas.some((c) => c.id === carpeta && c.speaker_id === yo);
      if (!demo && !mia) return responder(ruta, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
      const archivo = archivoDeMultipart(req.postDataBuffer() ?? Buffer.alloc(0), req.headers()["content-type"] ?? "");
      clips.set(dentro, { tipo: archivo.tipo, bytes: archivo.cuerpo.length, cuerpo: archivo.cuerpo });
      return responder(ruta, 200, { Key: camino, Id: uuid() });
    }
    return responder(ruta, 200, []);
  });

  return {
    usuarios,
    tablas,
    clips,
    pedidos,
    crearUsuario,
    fragmentoConfirmacion(u: Usuario) {
      const { access_token, refresh_token, token_type, expires_in } = sesion(u);
      return new URLSearchParams({ type: "signup", access_token, refresh_token, token_type, expires_in: String(expires_in) }).toString();
    },
    /** Deja a la página con la sesión de ese usuario ya iniciada (antes de cargarla). */
    async ingresarComo(u: Usuario) {
      await page.addInitScript((s) => localStorage.setItem("sb-kvvpcgvcoheneqvcgtmf-auth-token", JSON.stringify(s)), sesion(u));
    },
  };
}
