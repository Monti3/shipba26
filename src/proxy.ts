import { NextResponse, type NextRequest } from "next/server";
import { revisarEnvServidor, type EnvServidor } from "@/env/servidor";
import { evaluarPedido, ipDe } from "@/server/guardia";
import {
  COOKIE_SESION,
  DURACION_SESION_S,
  firmarSesion,
  igualSeguro,
  RENOVAR_SI_FALTAN_S,
  verificarSesion,
  type Rol,
  type Sesion,
} from "@/server/sesion";
import { LimitadorTasa } from "@/server/tasa";

/**
 * Proxy (el «middleware» de Next 16). Dos trabajos:
 * 1. Páginas: entrega la cookie de sesión firmada (HttpOnly) que después autoriza /api/*.
 * 2. /api/*: aplica la guardia (origen, tamaño, token, tasa) antes de que corra la ruta.
 *
 * La memoria de este módulo es por instancia: ver la nota en src/server/tasa.ts.
 */

const tasa = new LimitadorTasa();
const avisos = new LimitadorTasa(2_000);

export const config = {
  matcher: ["/((?!_next/|kit/|vendor/|fonts/|fixtures/|mediapipe/|favicon.ico).*)"],
};

export async function proxy(req: NextRequest) {
  const ruta = req.nextUrl.pathname;
  const entorno = revisarEnvServidor();
  const esApi = ruta === "/api" || ruta.startsWith("/api/");

  if (!entorno.ok) {
    if (!esApi) return NextResponse.next();
    // Falla cerrada y con un mensaje que dice qué cargar (solo nombres de variables, sin valores).
    console.error(JSON.stringify({ lg: "guardia", evento: "entorno_invalido", problemas: entorno.problemas }));
    return negar(503, "entorno", `Servidor mal configurado: ${entorno.problemas.join("; ")}`);
  }
  const env = entorno.env;
  const token = req.cookies.get(COOKIE_SESION)?.value;

  if (esApi) {
    const v = await evaluarPedido(
      {
        metodo: req.method,
        ruta,
        headers: req.headers,
        token,
        // Sin Content-Length (envío por tramos): se mide lo que Next ya guardó en memoria,
        // que a su vez está topeado por `proxyClientMaxBodySize` (next.config.ts).
        medirCuerpo: async () => (await req.clone().arrayBuffer()).byteLength,
      },
      { env, tasa },
    );
    if (!v.ok) {
      const ip = ipDe(req.headers);
      // Como mucho 10 avisos por minuto por IP: que un ataque no nos tape los logs.
      if (avisos.tocar(ip, 10, 60_000).ok) {
        console.warn(JSON.stringify({ lg: "guardia", evento: "rechazo", ruta, codigo: v.codigo, estado: v.estado, ip }));
      }
      return negar(v.estado, v.codigo, v.mensaje, v.reintentarEnS);
    }
    const res = NextResponse.next();
    if (v.sesion && env.LIVEGUIDE_SESSION_SECRET) {
      await renovarSiHaceFalta(req, res, env.LIVEGUIDE_SESSION_SECRET, v.sesion, v.sesion.rol);
    }
    return res;
  }

  // Páginas. Sin secreto (desarrollo) no hay token: la guardia lo deja pasar igual.
  const secreto = env.LIVEGUIDE_SESSION_SECRET;
  if (!secreto || (req.method !== "GET" && req.method !== "HEAD")) return NextResponse.next();

  const sesion = await verificarSesion(secreto, token);
  const llave = req.nextUrl.searchParams.get("llave");
  const traeLlave = ruta === "/vivo" && llave !== null;
  const rol = rolPara(env, sesion, traeLlave ? llave : null);

  let res: NextResponse;
  if (traeLlave) {
    // La llave no queda en la barra de direcciones ni en el historial.
    const limpia = req.nextUrl.clone();
    limpia.searchParams.delete("llave");
    res = NextResponse.redirect(limpia, 303);
  } else res = NextResponse.next();

  await renovarSiHaceFalta(req, res, secreto, sesion, rol);
  return res;
}

/** Sin llave configurada, cualquiera que abre la app es estudio. Con llave, solo quien la trae. */
function rolPara(env: EnvServidor, sesion: Sesion | null, llave: string | null): Rol {
  if (!env.LIVEGUIDE_STUDIO_KEY) return "e";
  if (llave !== null && igualSeguro(llave, env.LIVEGUIDE_STUDIO_KEY)) return "e";
  return sesion?.rol ?? "p";
}

async function renovarSiHaceFalta(req: NextRequest, res: NextResponse, secreto: string, sesion: Sesion | null, rol: Rol) {
  const ahoraS = Math.floor(Date.now() / 1000);
  const vigente = sesion && sesion.rol === rol && sesion.vence - ahoraS > RENOVAR_SI_FALTAN_S;
  if (vigente) return;
  const { token } = await firmarSesion(secreto, { rol, sid: sesion?.sid });
  const https = (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https");
  res.cookies.set({
    name: COOKIE_SESION,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    path: "/",
    maxAge: DURACION_SESION_S,
  });
}

function negar(estado: number, codigo: string, mensaje: string, reintentarEnS?: number) {
  return NextResponse.json(
    { error: mensaje, codigo },
    {
      status: estado,
      headers: {
        "Cache-Control": "no-store",
        ...(reintentarEnS ? { "Retry-After": String(reintentarEnS) } : {}),
      },
    },
  );
}
