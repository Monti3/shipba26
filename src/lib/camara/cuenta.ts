"use client";

import { supabase } from "@/lib/publico";
import type { Cuentas } from "./enlace";

/**
 * Gancho de cuentas para el emparejamiento: si hay sesión de speaker (Supabase Auth) en la
 * PC y en el celular, tiene que ser la misma cuenta.
 *
 * Cómo funciona: el celular manda su JWT dentro del canal sellado y la PC lo verifica
 * contra Supabase (`auth.getUser`), no confía en un id que le dicten.
 *
 * Estado al 13/12: el cliente compartido (`lib/publico`) no guarda sesión, así que acá no hay
 * cuenta en ningún lado y la regla no se aplica. Cuando entren las cuentas (/entrar), alcanza
 * con que `supabase()` devuelva el cliente con la sesión del speaker, o con cambiar ese import.
 */
export const cuentasSupabase: Cuentas = {
  propia: async () => {
    try {
      return (await supabase()?.auth.getSession())?.data.session?.user.id ?? null;
    } catch {
      return null;
    }
  },
  prueba: async () => {
    try {
      return (await supabase()?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
  },
  verificar: async (jwt) => {
    try {
      return (await supabase()?.auth.getUser(jwt))?.data.user?.id ?? null;
    } catch {
      return null;
    }
  },
};
