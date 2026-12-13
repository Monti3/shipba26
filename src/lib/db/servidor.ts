import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { charla, charlasPublicadas, reelPublicado, reelsPublicados } from "./lecturas";

/**
 * Las mismas lecturas, cacheadas para las páginas del oyente (Cache Components).
 * Lo publicado cambia poco: un minuto de caché alcanza y la navegación queda instantánea.
 * Cuando exista la publicación, `revalidateTag("publicado")` las refresca al instante.
 */

export async function primerosReels() {
  "use cache";
  cacheLife("minutes");
  cacheTag("publicado");
  return reelsPublicados();
}

export async function reelParaCompartir(id: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("publicado");
  return reelPublicado(id);
}

export async function listaDeCharlas() {
  "use cache";
  cacheLife("minutes");
  cacheTag("publicado");
  return charlasPublicadas();
}

export async function charlaPublicada(id: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("publicado");
  return charla(id);
}
