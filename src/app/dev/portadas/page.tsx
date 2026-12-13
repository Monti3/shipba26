import { notFound } from "next/navigation";
import { LabPortadas } from "./LabPortadas";

/** Laboratorio de portadas de reels (desarrollo). No está en el menú y no existe en producción. */
export default function PaginaPortadas() {
  if (process.env.NODE_ENV === "production") notFound();
  return <LabPortadas />;
}
