import type { Metadata } from "next";
import { PaginaRapido } from "@/components/rapido/PaginaRapido";

export const metadata: Metadata = {
  title: "LiveGuide · Carril rápido",
  description: "Visuales en menos de un segundo desde la palabra, sin LLM, en el navegador.",
};

export default function Rapido() {
  return <PaginaRapido />;
}
