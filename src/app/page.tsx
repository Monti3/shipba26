import { Hero } from "@/components/home/Hero";
import { BarraPestanas, EncabezadoCelular, NavEscritorio } from "@/components/home/Navegacion";
import { ComoFunciona, EnVivoAhora, Pie, ReelsDeHoy } from "@/components/home/Secciones";

export default function Inicio() {
  return (
    <>
      <NavEscritorio />
      <EncabezadoCelular />
      <main>
        <Hero />
        <div className="flex flex-col gap-24 pt-8 md:gap-32">
          <EnVivoAhora />
          <ReelsDeHoy />
          <ComoFunciona />
        </div>
      </main>
      <Pie />
      <BarraPestanas />
    </>
  );
}
