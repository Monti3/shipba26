"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Flecha } from "@/design/icons";

const LARGO = 5;

/** Saca el código de lo que se escriba o pegue: «abcde», «ab cde» o un link …/s/ABCDE. */
function limpiar(valor: string): { codigo: string; raro: boolean } {
  const link = valor.match(/\/s\/([a-z]{5})/i);
  if (link) return { codigo: link[1].toUpperCase(), raro: false };
  const sinEspacios = valor.replace(/[\s-]/g, "");
  const letras = sinEspacios.replace(/[^a-z]/gi, "").toUpperCase();
  return { codigo: letras.slice(0, LARGO), raro: letras.length !== sinEspacios.length };
}

/**
 * Entrada del público: un solo campo real (accesible, pegable, autocompletable en iOS)
 * que se ve como cinco casilleros. Con las cinco letras, «Entrar» lleva a /s/CODIGO.
 */
export function EntrarConCodigo() {
  const router = useRouter();
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [codigo, setCodigo] = useState("");
  const [raro, setRaro] = useState(false);
  const [foco, setFoco] = useState(false);
  const [yendo, setYendo] = useState(false);
  const completo = codigo.length === LARGO;

  // «Entrar con código» de la barra lleva a #entrar: el campo queda listo para escribir.
  useEffect(() => {
    const enfocar = () => {
      if (location.hash === "#entrar") campo.current?.focus({ preventScroll: true });
    };
    enfocar();
    window.addEventListener("hashchange", enfocar);
    return () => window.removeEventListener("hashchange", enfocar);
  }, []);

  const aviso = raro
    ? "Solo letras, de la A a la Z."
    : /[ILO]/.test(codigo)
      ? "Ojo: los códigos no usan I, L ni O."
      : null;

  const entrar = () => {
    if (!completo || yendo) return;
    setYendo(true);
    router.push(`/s/${codigo}`);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        entrar();
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor={id} className="sr-only">
        Código de la charla
      </label>
      <div className="flex gap-2.5 max-sm:flex-col">
        <div className="relative flex-1" onClick={() => campo.current?.focus()}>
          <div aria-hidden className="grid grid-cols-5 gap-2">
            {Array.from({ length: LARGO }, (_, i) => {
              const letra = codigo[i];
              const activo = foco && (i === codigo.length || (completo && i === LARGO - 1));
              return (
                <span
                  key={i}
                  className={`grid h-16 place-items-center rounded-[20px] border font-mono text-[26px] font-light transition-colors ${
                    activo ? "border-white/70 bg-white/[0.09]" : letra ? "border-white/25 bg-white/[0.06]" : "border-linea bg-white/[0.03]"
                  }`}
                >
                  {letra ?? (activo ? <span className="h-7 w-px animate-pulse bg-tinta" /> : "")}
                </span>
              );
            })}
          </div>
          <input
            ref={campo}
            id={id}
            name="codigo"
            value={codigo}
            onChange={(e) => {
              const r = limpiar(e.target.value);
              setCodigo(r.codigo);
              setRaro(r.raro);
            }}
            onFocus={() => setFoco(true)}
            onBlur={() => setFoco(false)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={`${id}-ayuda`}
            aria-invalid={raro || undefined}
            className="absolute inset-0 h-full w-full cursor-text rounded-2xl bg-transparent text-transparent caret-transparent opacity-0 outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!completo || yendo}
          className="boton-primario h-16 px-7 text-[17px]"
        >
          {yendo ? "Entrando…" : "Entrar"}
          <Flecha size={20} />
        </button>
      </div>
      <p id={`${id}-ayuda`} aria-live="polite" className={`text-[14px] ${aviso ? "text-tinta" : "text-tinta-3"}`}>
        {aviso ?? "Son cinco letras. Está en la pantalla de la charla, abajo del QR."}
      </p>
    </form>
  );
}
