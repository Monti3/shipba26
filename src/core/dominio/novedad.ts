/** Palabras con contenido, sin acentos ni terminación, para comparar ideas y no letras. */
function raices(texto: string): string[] {
  const palabras = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const fuertes = palabras.filter((p) => p.length > 3 || /\d/.test(p));
  return [...new Set((fuertes.length ? fuertes : palabras).map((p) => p.slice(0, 6)))];
}

/** Los puntos que dicen algo que todavía no está en `mostrado` (ni repiten a otro de la lista). */
export function puntosNuevos(puntos: string[], mostrado: string[]): string[] {
  const vistos = mostrado.map((t) => new Set(raices(t)));
  return puntos.filter((p) => {
    const suyas = raices(p);
    const repetido =
      !suyas.length || vistos.some((v) => suyas.filter((r) => v.has(r)).length / suyas.length >= 0.6);
    if (!repetido) vistos.push(new Set(suyas));
    return !repetido;
  });
}
