"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/publico";
import type { Database } from "./tipos";

/**
 * El cliente de Supabase de la app, con los tipos de la base. Es EL MISMO que usa el vivo
 * (src/lib/publico.ts): un solo cliente por pestaña, así la sesión de la cuenta vale también
 * para Realtime y para subir clips. Null si Supabase está apagado.
 *
 * Sesión: cliente puro, guardada en localStorage (sin cookies ni @supabase/ssr). Por qué: docs/datos.md.
 */
export function db(): SupabaseClient<Database> | null {
  return supabase() as unknown as SupabaseClient<Database> | null;
}
