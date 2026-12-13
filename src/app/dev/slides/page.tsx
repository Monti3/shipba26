import { notFound } from "next/navigation";
import { Galeria } from "./Galeria";

/** Galería de desarrollo del kit y la slide base. No está en el menú y no existe en producción. */
export default function PaginaGaleria() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Galeria />;
}
