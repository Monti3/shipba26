import type { Metadata } from "next";
import { Entrar } from "@/components/cuenta/Entrar";

export const metadata: Metadata = {
  title: "LiveGuide · Tu cuenta",
  description: "Ingresá o creá tu cuenta: tus charlas quedan guardadas para revisarlas y publicarlas.",
};

export default function PaginaEntrar() {
  return <Entrar />;
}
