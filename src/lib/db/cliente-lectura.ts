import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente de solo lectura para lo publicado. Sirve en el servidor y en el navegador
 * (`src/lib/publico.ts` es "use client": no se puede llamar desde un Server Component).
 *
 * Mismo proyecto y misma clave anónima que `src/lib/publico.ts` (pública por diseño; RLS decide
 * qué se lee). PENDIENTE al integrar cuentas: usar el cliente compartido que deje esa rama y
 * borrar estos valores repetidos.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kvvpcgvcoheneqvcgtmf.supabase.co";
const CLAVE =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2dnBjZ3Zjb2hlbmVxdmNndG1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNzUzMjUsImV4cCI6MjExMjc1MTMyNX0.AOD-1QUaoh0SSXkdoFgceWTpIANh-kE2QPK9sy9jMP0";

let cliente: SupabaseClient | null = null;

export function clienteLectura(): SupabaseClient | null {
  if (!URL || !CLAVE) return null;
  cliente ??= createClient(URL, CLAVE, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return cliente;
}
