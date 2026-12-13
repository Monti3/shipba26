import { z } from "zod";

/**
 * Recibe los errores y latencias que junta el navegador (src/observabilidad/registro.ts)
 * y los escribe como una línea JSON en los logs del servidor. No guarda nada más.
 * La guardia del proxy ya limitó origen, tamaño y tasa.
 */
const EventoSchema = z.object({
  t: z.number(),
  tipo: z.enum(["error", "latencia", "slide", "nav", "vital"]),
  nombre: z.string().max(130),
  ms: z.number().min(0).max(3_600_000).optional(),
  estado: z.number().int().min(0).max(599).optional(),
  detalle: z.string().max(610).optional(),
  ruta: z.string().max(200).optional(),
});
const EntradaSchema = z.object({ eventos: z.array(EventoSchema).min(1).max(40) });

export async function POST(req: Request) {
  const entrada = EntradaSchema.safeParse(await req.json().catch(() => null));
  if (!entrada.success) return Response.json({ error: "Registro inválido" }, { status: 400 });
  const { eventos } = entrada.data;
  const conError = eventos.some((e) => e.tipo === "error" || e.tipo === "slide");
  const linea = JSON.stringify({ lg: "cliente", agente: (req.headers.get("user-agent") ?? "").slice(0, 160), eventos });
  if (conError) console.error(linea);
  else console.log(linea);
  return new Response(null, { status: 204 });
}
