"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { mailDeCuenta } from "@/core";
import { Marca } from "@/components/home/Marca";
import { ingresar, registrar, salir, useCuenta } from "@/lib/db/cuenta";
import type { Rol } from "@/lib/db/tipos";

type Modo = "ingresar" | "registrar";

const ROLES: { rol: Rol; titulo: string; texto: string }[] = [
  { rol: "speaker", titulo: "Doy charlas", texto: "Tus charlas quedan guardadas: revisás slides y reels, y publicás." },
  { rol: "oyente", titulo: "Vengo a escuchar", texto: "Seguís charlas en vivo y guardás las que te gustaron." },
];

/** A dónde volver después de ingresar: solo rutas de esta app (`?siguiente=/vivo`). */
function destino(rol: Rol): string {
  const pedido = new URLSearchParams(window.location.search).get("siguiente");
  if (pedido && /^\/(?!\/)/.test(pedido)) return pedido;
  return rol === "speaker" ? "/mis-charlas" : "/";
}

/** Ingresar o crear cuenta, con mail y contraseña. Una pantalla, dos modos. */
export function Entrar() {
  const cuenta = useCuenta();
  const router = useRouter();
  const id = useId();
  const [modo, setModo] = useState<Modo>("ingresar");
  const [rol, setRol] = useState<Rol>("speaker");
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const cambiarModo = (m: Modo) => {
    setModo(m);
    setError(null);
    setConfirmar(false);
  };

  const enviar = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const r = modo === "ingresar" ? await ingresar(email, clave) : await registrar({ nombre, email, clave, rol });
    setEnviando(false);
    if (!r.ok) return setError(r.error);
    if (r.confirmarMail) return setConfirmar(true);
    setClave("");
    // Al ingresar el rol sale del perfil; hasta que llegue, se va a lo que pidió el link o al inicio.
    router.replace(destino(modo === "registrar" ? rol : "oyente"));
  };

  return (
    <main className="relative flex min-h-dvh flex-col bg-noche px-5 text-tinta md:px-10">
      <header className="flex h-14 shrink-0 items-center pt-[env(safe-area-inset-top)] md:h-16">
        <Marca />
      </header>

      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10 pb-[max(env(safe-area-inset-bottom),40px)]">
        {cuenta.estado === "activa" ? (
          <>
            <p className="dato text-tinta-3">Tu cuenta</p>
            <h1 className="mt-4 text-[clamp(34px,6vw,48px)] leading-[1.02] font-extralight tracking-[-0.045em]">Hola, {cuenta.nombre}.</h1>
            <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">Ingresaste con {cuenta.email}.</p>
            <div className="mt-8 flex flex-col gap-2.5">
              <Link href="/mis-charlas" className="boton-primario boton-g w-full">
                Mis charlas
              </Link>
              <Link href="/vivo" className="boton boton-g w-full">
                Dar una charla
              </Link>
              <button type="button" onClick={() => void salir()} className="boton-fantasma mt-1 w-full">
                Salir de la cuenta
              </button>
            </div>
          </>
        ) : confirmar ? (
          <>
            <p className="dato text-tinta-3">Falta un paso</p>
            <h1 className="mt-4 text-[clamp(34px,6vw,48px)] leading-[1.02] font-extralight tracking-[-0.045em]">Revisá tu mail.</h1>
            <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">
              Te mandamos un link a <span className="text-tinta">{mailDeCuenta(email)}</span>. Abrilo y después ingresá con tu contraseña.
            </p>
            <button type="button" onClick={() => cambiarModo("ingresar")} className="boton-primario boton-g mt-8 w-full">
              Ya lo abrí: ingresar
            </button>
          </>
        ) : (
          <>
            <h1 className="text-[clamp(34px,6vw,48px)] leading-[1.02] font-extralight tracking-[-0.045em]">
              {modo === "ingresar" ? "Ingresá a tu cuenta." : "Creá tu cuenta."}
            </h1>
            <p className="mt-4 text-[16px] leading-relaxed text-tinta-2">
              {modo === "ingresar" ? "Tus charlas, slides y reels te están esperando." : "Con cuenta, cada charla queda guardada para revisarla y publicarla."}
            </p>

            <div role="group" aria-label="Qué querés hacer" className="mt-8 grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={modo === "ingresar"} onClick={() => cambiarModo("ingresar")} className="boton">
                Ingresar
              </button>
              <button type="button" aria-pressed={modo === "registrar"} onClick={() => cambiarModo("registrar")} className="boton">
                Crear cuenta
              </button>
            </div>

            <form onSubmit={enviar} className="mt-6 flex flex-col gap-4" noValidate={false}>
              {modo === "registrar" && (
                <>
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-2 text-[14px] text-tinta-2">¿Para qué la vas a usar?</legend>
                    {ROLES.map((r) => (
                      <label
                        key={r.rol}
                        className={`flex cursor-pointer items-start gap-3.5 rounded-[20px] border px-4 py-3.5 transition-colors ${
                          rol === r.rol ? "border-tinta bg-white/[0.06]" : "border-linea hover:border-linea-2"
                        }`}
                      >
                        <input type="radio" name={`${id}-rol`} value={r.rol} checked={rol === r.rol} onChange={() => setRol(r.rol)} className="sr-only" />
                        <span className="hecho mt-0.5" data-ok={rol === r.rol ? "" : undefined} />
                        <span className="min-w-0">
                          <span className="block text-[16px] font-medium">{r.titulo}</span>
                          <span className="mt-0.5 block text-[14px] leading-snug text-tinta-2">{r.texto}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <label className="flex flex-col gap-2">
                    <span className="text-[14px] text-tinta-2">Tu nombre</span>
                    <input className="campo h-12 text-[16px]" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required maxLength={80} placeholder="Como querés que te vean" />
                  </label>
                </>
              )}
              <label className="flex flex-col gap-2">
                <span className="text-[14px] text-tinta-2">Mail o usuario</span>
                <input className="campo h-12 text-[16px]" type="text" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required placeholder="vos@ejemplo.com o tu usuario" aria-invalid={error ? true : undefined} />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-[14px] text-tinta-2">Contraseña</span>
                <input
                  className="campo h-12 text-[16px]"
                  type="password"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  autoComplete={modo === "ingresar" ? "current-password" : "new-password"}
                  required
                  minLength={6}
                  placeholder={modo === "ingresar" ? "Tu contraseña" : "Al menos 6 caracteres"}
                  aria-invalid={error ? true : undefined}
                />
              </label>

              <p role="alert" className={`min-h-5 text-[14px] leading-snug text-tinta ${error ? "" : "invisible"}`}>
                {error ?? "·"}
              </p>

              <button type="submit" disabled={enviando || cuenta.estado === "cargando"} className="boton-primario boton-g w-full">
                {enviando ? (modo === "ingresar" ? "Ingresando…" : "Creando la cuenta…") : modo === "ingresar" ? "Ingresar" : "Crear cuenta"}
              </button>
            </form>

            <p className="mt-8 border-t border-linea pt-5 text-[14px] leading-relaxed text-tinta-3">
              Sin cuenta también podés{" "}
              <Link href="/vivo" className="text-tinta-2 underline decoration-white/25 underline-offset-4 hover:text-tinta">
                dar una charla de prueba
              </Link>{" "}
              o{" "}
              <Link href="/#entrar" className="text-tinta-2 underline decoration-white/25 underline-offset-4 hover:text-tinta">
                entrar a una con código
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </main>
  );
}
