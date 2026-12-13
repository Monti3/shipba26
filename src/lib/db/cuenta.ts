"use client";

import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { mailDeCuenta } from "@/core";
import { db } from "./cliente";
import type { Rol } from "./tipos";

/**
 * La cuenta de quien usa la app (speaker u oyente). Supabase Auth con mail + contraseña.
 *
 *   const cuenta = useCuenta();
 *   if (cuenta.estado === "activa") cuenta.nombre, cuenta.rol, cuenta.id
 *
 * - "cargando": todavía no se leyó la sesión guardada (primer render y servidor).
 * - "anonima": sin cuenta. Todo lo que hoy anda sin cuenta sigue andando.
 * - "activa": con sesión. El perfil (nombre, rol) viene de la tabla `perfiles`.
 */
export type Cuenta =
  | { estado: "cargando" }
  | { estado: "anonima" }
  | { estado: "activa"; id: string; email: string; nombre: string; rol: Rol; avatarUrl: string | null };

const CARGANDO: Cuenta = { estado: "cargando" };
let cuenta: Cuenta = CARGANDO;
let escuchando = false;
const oyentes = new Set<() => void>();

function fijar(siguiente: Cuenta) {
  cuenta = siguiente;
  oyentes.forEach((fn) => fn());
}

const esRol = (r: unknown): r is Rol => r === "speaker" || r === "oyente";

/** Lo que se sabe de la cuenta con solo la sesión (sin ir a la base). */
function desdeSesion(s: Session): Extract<Cuenta, { estado: "activa" }> {
  const meta = s.user.user_metadata ?? {};
  const email = s.user.email ?? "";
  return {
    estado: "activa",
    id: s.user.id,
    email,
    nombre: (typeof meta.nombre === "string" && meta.nombre.trim()) || (typeof meta.usuario === "string" && meta.usuario.trim()) || email.split("@")[0] || "Mi cuenta",
    rol: esRol(meta.rol) ? meta.rol : "oyente",
    avatarUrl: null,
  };
}

async function completarPerfil(id: string) {
  const sb = db();
  if (!sb) return;
  const { data } = await sb.from("perfiles").select("nombre, rol, avatar_url").eq("id", id).maybeSingle();
  // Si la tabla todavía no existe o no contesta, queda lo de la sesión.
  if (!data || cuenta.estado !== "activa" || cuenta.id !== id) return;
  fijar({ ...cuenta, nombre: data.nombre?.trim() || cuenta.nombre, rol: esRol(data.rol) ? data.rol : cuenta.rol, avatarUrl: data.avatar_url });
}

function escuchar() {
  if (escuchando) return;
  escuchando = true;
  const sb = db();
  if (!sb) return fijar({ estado: "anonima" });
  // Avisa enseguida con la sesión guardada (INITIAL_SESSION) y después con cada cambio.
  sb.auth.onAuthStateChange((_evento, sesion) => {
    if (!sesion) return fijar({ estado: "anonima" });
    const previa = cuenta;
    const misma = previa.estado === "activa" && previa.id === sesion.user.id;
    if (!misma) fijar(desdeSesion(sesion));
    // Fuera del callback: supabase-js no deja pedir datos desde adentro.
    if (!misma) setTimeout(() => void completarPerfil(sesion.user.id), 0);
  });
}

function suscribir(fn: () => void) {
  oyentes.add(fn);
  escuchar();
  return () => void oyentes.delete(fn);
}

export const leerCuenta = () => cuenta;

export function useCuenta(): Cuenta {
  return useSyncExternalStore(suscribir, leerCuenta, () => CARGANDO);
}

/* ------------------------------ acciones ------------------------------ */

export type Resultado = { ok: true; confirmarMail?: boolean } | { ok: false; error: string };

/** Los errores de Supabase Auth, dichos para una persona. */
function traducir(mensaje: string, codigo?: string): string {
  const m = mensaje.toLowerCase();
  if (codigo === "invalid_credentials" || m.includes("invalid login")) return "El mail o la contraseña no coinciden.";
  if (codigo === "user_already_exists" || m.includes("already registered")) return "Ya hay una cuenta con ese mail. Probá ingresar.";
  if (codigo === "email_not_confirmed" || m.includes("not confirmed")) return "Falta confirmar el mail: abrí el link que te mandamos.";
  if (codigo === "weak_password" || m.includes("password should")) return "La contraseña es muy corta: usá al menos 6 caracteres.";
  // Supabase también usa over_email_send_rate_limit para la espera entre dos pedidos del mismo mail.
  const segundos = m.match(/after (\d+) seconds?\b/)?.[1];
  if (segundos && m.includes("security purposes")) return `Esperá ${segundos} ${segundos === "1" ? "segundo" : "segundos"} y probá de nuevo.`;
  if (codigo === "over_email_send_rate_limit" || m.includes("email rate limit"))
    return "Se alcanzó el límite de envío de mails. Revisá si ya te llegó la confirmación, incluso en spam. Si no llegó, probá más tarde.";
  if (codigo === "over_request_rate_limit" || m.includes("rate limit") || m.includes("security purposes"))
    return "Demasiadas solicitudes. Probá de nuevo más tarde.";
  if (m.includes("invalid") && m.includes("email")) return "Ese mail no parece válido.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "El registro está cerrado en este momento.";
  if (m.includes("failed to fetch") || m.includes("network")) return "No pudimos conectarnos. Revisá tu conexión y probá de nuevo.";
  return "No pudimos completar el pedido. Probá de nuevo.";
}

const SIN_SUPABASE: Resultado = { ok: false, error: "Las cuentas no están disponibles en este momento." };

export async function ingresar(email: string, clave: string): Promise<Resultado> {
  const sb = db();
  if (!sb) return SIN_SUPABASE;
  try {
    const { error } = await sb.auth.signInWithPassword({ email: mailDeCuenta(email), password: clave });
    return error ? { ok: false, error: traducir(error.message, error.code) } : { ok: true };
  } catch (e) {
    return { ok: false, error: traducir((e as Error).message) };
  }
}

export async function registrar(datos: { nombre: string; email: string; clave: string; rol: Rol }): Promise<Resultado> {
  const sb = db();
  if (!sb) return SIN_SUPABASE;
  try {
    const { data, error } = await sb.auth.signUp({
      email: mailDeCuenta(datos.email),
      password: datos.clave,
      options: {
        emailRedirectTo: new URL("/entrar", window.location.origin).href,
        // El trigger `al_crear_usuario` arma el perfil con esto.
        data: { nombre: datos.nombre.trim(), rol: datos.rol, usuario: mailDeCuenta(datos.email).split("@")[0] },
      },
    });
    if (error) return { ok: false, error: traducir(error.message, error.code) };
    // Con «Confirm email» activado en Supabase no hay sesión hasta abrir el mail.
    // (Y si el mail ya estaba registrado, Supabase contesta igual, sin identidades.)
    if (!data.session) {
      if (data.user && data.user.identities?.length === 0) return { ok: false, error: "Ya hay una cuenta con ese mail. Probá ingresar." };
      return { ok: true, confirmarMail: true };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: traducir((e as Error).message) };
  }
}

export async function salir(): Promise<void> {
  // Solo esta pestaña/dispositivo; si falla la red, la sesión local se borra igual.
  await db()?.auth.signOut({ scope: "local" }).catch(() => {});
}
