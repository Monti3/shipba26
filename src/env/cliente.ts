import { z } from "zod";

/**
 * Variables de entorno que viajan al navegador (prefijo NEXT_PUBLIC_).
 * Next las reemplaza en el build solo si se leen con el nombre completo, por eso
 * se listan una por una en vez de recorrer `process.env`.
 */

const EsquemaCliente = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.url("tiene que ser una URL (https://xxxx.supabase.co)").optional(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, "no parece una clave anónima de Supabase").optional(),
  })
  .superRefine((env, ctx) => {
    const tieneUrl = Boolean(env.NEXT_PUBLIC_SUPABASE_URL);
    const tieneClave = Boolean(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    if (tieneUrl !== tieneClave) {
      ctx.addIssue({
        code: "custom",
        path: [tieneUrl ? "NEXT_PUBLIC_SUPABASE_ANON_KEY" : "NEXT_PUBLIC_SUPABASE_URL"],
        message: "falta: las dos variables de Supabase van juntas",
      });
    }
  });

export type EnvCliente = z.infer<typeof EsquemaCliente>;

export function leerEnvCliente(fuente: Record<string, string | undefined>): EnvCliente {
  const limpio: Record<string, string> = {};
  for (const [k, v] of Object.entries(fuente)) {
    if (typeof v === "string" && v.trim() !== "") limpio[k] = v;
  }
  const r = EsquemaCliente.safeParse(limpio);
  if (!r.success) {
    const problemas = r.error.issues.map((i) => `  · ${i.path.join(".") || "entorno"}: ${i.message}`);
    throw new Error(`Configuración inválida del cliente:\n${problemas.join("\n")}`);
  }
  return r.data;
}

let cache: EnvCliente | null = null;

/** Entorno público validado. Sin las variables de Supabase, el público queda apagado. */
export function envCliente(): EnvCliente {
  cache ??= leerEnvCliente({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return cache;
}
