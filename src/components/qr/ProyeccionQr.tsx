"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Marca } from "@/components/home/Marca";
import { LETRAS_CODIGO, normalizarCodigo } from "@/lib/qr/qr";
import { QrCharla } from "./QrCharla";

/**
 * Pantalla de proyección (/vivo/qr?codigo=XXXXX): el QR a pantalla completa para la segunda
 * pantalla o el proyector. Mantiene la pantalla despierta y entra a pantalla completa con F
 * o doble clic. Si falta el código, lo pide.
 */
export function ProyeccionQr() {
  const params = useSearchParams();
  const crudo = params.get("codigo");
  const codigo = normalizarCodigo(crudo);

  // Que el proyector no se duerma en medio de la charla.
  useEffect(() => {
    if (!codigo || !("wakeLock" in navigator)) return;
    let bloqueo: WakeLockSentinel | null = null;
    const pedir = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((b) => (bloqueo = b))
        .catch(() => {});
    };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      document.removeEventListener("visibilitychange", pedir);
      bloqueo?.release().catch(() => {});
    };
  }, [codigo]);

  const [completa, setCompleta] = useState(false);
  useEffect(() => {
    const alternar = () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f" && !(e.target instanceof HTMLInputElement) && !e.metaKey && !e.ctrlKey) alternar();
    };
    const cambio = () => setCompleta(Boolean(document.fullscreenElement));
    window.addEventListener("keydown", tecla);
    window.addEventListener("dblclick", alternar);
    document.addEventListener("fullscreenchange", cambio);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("dblclick", alternar);
      document.removeEventListener("fullscreenchange", cambio);
    };
  }, []);

  if (!codigo) return <FaltaCodigo crudo={crudo} />;

  // ?variante=compacta: vista previa de la versión de panel lateral, en una columna de 320 px.
  if (params.get("variante") === "compacta") {
    return (
      <main className="flex h-dvh justify-end bg-noche">
        <aside className="h-full w-[320px] border-l border-linea bg-noche-2 p-5">
          <QrCharla codigo={codigo} />
        </aside>
      </main>
    );
  }

  return (
    <div className="relative h-dvh w-full">
      <QrCharla codigo={codigo} variante="proyector" />
      {!completa && (
        <p className="dato pointer-events-none absolute top-4 right-5 text-tinta-3" aria-hidden>
          F · pantalla completa
        </p>
      )}
    </div>
  );
}

function FaltaCodigo({ crudo }: { crudo: string | null }) {
  const router = useRouter();
  const [valor, setValor] = useState("");
  const listo = normalizarCodigo(valor);
  return (
    <main className="relative grid min-h-dvh place-items-center bg-noche px-5 py-24">
      <div className="absolute top-[max(env(safe-area-inset-top),20px)] left-5 md:left-10">
        <Marca />
      </div>
      <form
        className="flex w-full max-w-[600px] flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (listo) router.replace(`/vivo/qr?codigo=${listo}`);
        }}
      >
        <p className="dato text-tinta-3">{crudo ? `«${crudo.slice(0, 12)}» no es un código de charla` : "Falta el código de la charla"}</p>
        <h1 className="text-[clamp(34px,5vw,56px)] leading-none font-light tracking-[-0.05em]">¿Qué charla proyectamos?</h1>
        <p className="text-tinta-2">
          Esta pantalla muestra el QR para que el público entre desde el celular. Abrila desde el estudio con «Proyectar», o escribí el código de 5 letras que aparece
          ahí.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            autoFocus
            value={valor}
            onChange={(e) =>
              setValor(
                e.target.value
                  .toUpperCase()
                  .split("")
                  .filter((l) => LETRAS_CODIGO.includes(l))
                  .join("")
                  .slice(0, 5),
              )
            }
            aria-label="Código de la charla"
            placeholder="KQXTR"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="campo h-16 w-[250px] rounded-[14px] px-5 font-mono text-[32px] tracking-[0.18em] placeholder:text-tinta-3/50"
          />
          <button type="submit" disabled={!listo} className="boton-primario boton-g h-16">
            Mostrar QR
          </button>
        </div>
        <p className="dato text-tinta-3">5 letras · sin I, L ni O</p>
      </form>
    </main>
  );
}
