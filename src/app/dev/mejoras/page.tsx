import { notFound } from "next/navigation";
import { Mejoras } from "./Mejoras";

export default function Pagina() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Mejoras />;
}
