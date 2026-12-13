"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { buscarCharlaEnVivo } from "@/lib/publico";

/**
 * «Ver una charla»: si hay una charla en vivo (la de este dispositivo o la que conteste
 * en el vestíbulo), entra a ella; si no, baja a la sección «En vivo».
 */
export function VerCharla({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const [buscando, setBuscando] = useState(false);
  const ir = async () => {
    setBuscando(true);
    let codigo: string | null = null;
    try {
      codigo = localStorage.getItem("lg-charla-vivo");
    } catch {}
    codigo ??= await buscarCharlaEnVivo();
    setBuscando(false);
    if (codigo) router.push(`/s/${codigo}`);
    else document.getElementById("en-vivo")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <button type="button" onClick={ir} disabled={buscando} aria-busy={buscando} className={className}>
      {children}
    </button>
  );
}
