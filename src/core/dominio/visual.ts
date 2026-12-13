import { z } from "zod";

export const planos = [
  "mapa",
  "humano",
  "reducir",
  "placa",
  "tapa",
  "interior",
  "cristal",
  "cabello",
  "hilo",
  "superficie",
  "capas",
  "descenso",
  "suelo",
  "canal",
  "mecanismo",
  "trayectorias",
  "flujo",
  "comparar",
  "contenedor",
] as const;
export const acciones = [
  ...planos,
  "abrir",
  "cerrar",
  "demostrar",
  "invertir",
  "detener",
  "reanudar",
  "velocidad",
  "radio",
  "volver",
  "salir",
] as const;
export const formas = [
  "persona",
  "corazon",
  "pulmon",
  "gota",
  "moneda",
  "tienda",
  "paquete",
  "nube",
  "servidor",
  "base",
  "reloj",
  "objetivo",
  "sol",
  "luna",
  "energia",
  "nucleo",
  "planta",
  "libro",
  "grupo",
] as const;
export const relaciones = ["ruta", "ciclo", "ramas", "convergencia", "magnitudes", "red"] as const;
const nombre = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[^<>]+$/u);
export const Mapa = z
  .strictObject({
    relacion: z.enum(relaciones),
    foco: z.int().min(0).max(5).nullable(),
    unidad: nombre.nullable(),
    objetos: z
      .array(z.strictObject({ nombre, forma: z.enum(formas), cantidad: z.number().min(0).max(1e15).nullable() }))
      .min(2)
      .max(6),
    enlaces: z.array(z.tuple([z.int(), z.int()])).max(8),
  })
  .refine((m) => {
    const n = m.objetos.length;
    return (
      new Set(m.objetos.map((o) => o.nombre)).size === n &&
      (m.foco === null || m.foco < n) &&
      (m.relacion !== "magnitudes" || m.objetos.every((o) => o.cantidad !== null)) &&
      (m.relacion !== "red" || m.enlaces.length > 0) &&
      m.enlaces.every(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && a !== b)
    );
  });
export type Mapa = z.infer<typeof Mapa>;
export const Intencion = z.strictObject({
  mapa: Mapa.nullable().optional(),
  accion: z.enum(acciones),
  valor: z.number().finite().nullable(),
  evidencia: z.string().trim().min(1).max(160),
  certeza: z.number().min(0).max(1),
});
export type Intencion = z.infer<typeof Intencion>;
export const FotoVisual = z
  .strictObject({
    mapa: Mapa.optional(),
    v: z.literal(1),
    epoch: z.int().nonnegative(),
    rev: z.int().nonnegative(),
    plano: z.enum(planos).nullable(),
    previo: z.enum(planos).nullable(),
    abierto: z.boolean(),
    ciclo: z.boolean(),
    factor: z.number().min(1).max(1e9),
    capas: z.int().min(1).max(10),
    radio: z.number().min(0.2).max(1.3),
    velocidad: z.number().min(-4).max(4),
    giro: z.number().min(-4).max(4),
    fase: z.number().finite(),
    desde: z.int().nonnegative(),
  })
  .refine((f) => f.plano !== "mapa" || Boolean(f.mapa));
export type FotoVisual = z.infer<typeof FotoVisual>;
export function inicioVisual(epoch = 0): FotoVisual {
  return {
    v: 1,
    epoch,
    rev: 0,
    plano: null,
    previo: null,
    abierto: true,
    ciclo: false,
    factor: 1,
    capas: 6,
    radio: 1,
    velocidad: 1.35,
    giro: 1.35,
    fase: 0,
    desde: 0,
  };
}
export const esMotor = (p: FotoVisual["plano"]) => p === "mecanismo" || p === "trayectorias";
export const esCanal = (p: FotoVisual["plano"]) => p === "canal" || p === "flujo";
export function faseEn(f: FotoVisual, ahora: number) {
  return (f.fase + Math.max(0, ahora - f.desde) * 0.001 * f.velocidad) % (2 * Math.PI);
}
export function posicionBiela(a: number, r: number, L = 3) {
  if (r <= 0 || r >= L) throw new RangeError("La biela debe superar al radio");
  const x = r * Math.cos(a),
    y = r * Math.sin(a);
  return { x, y, piston: x + Math.sqrt(L * L - y * y) };
}
const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function conEvidencia(dato: unknown, nuevo: string) {
  const r = Intencion.safeParse(dato);
  if (!r.success || r.data.certeza < 0.68) return null;
  const cita = normalizar(r.data.evidencia);
  // Una cita recortada no debe invertir el significado de una orden negada.
  const texto = normalizar(nuevo);
  if (
    ["abrir", "cerrar", "reducir", "invertir", "detener", "reanudar"].includes(r.data.accion) &&
    /\b(no|nunca|tampoco|sin)\s+(?:la |lo |nos |se )?(?:abr|cerr|cier|achic|redu|inver|deten|rean|fren)/.test(texto)
  )
    return null;
  if (r.data.accion === "mapa" && !r.data.mapa) return null;
  return cita.length >= 2 && (" " + normalizar(nuevo) + " ").includes(" " + cita + " ") ? r.data : null;
}
