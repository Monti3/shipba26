"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/core/react";
import { fuenteOcupada, type EstadoEnsayo } from "@/core/dominio/ensayo";
import { Descargar, Pausa, Play, Reiniciar } from "@/design/icons";
import { prepararAudio } from "@/lib/audio";
import { segmentosDesdeJson } from "@/lib/importar";
import { useMetricas } from "@/lib/metricas";
import { desplazar, enParalelo, esLocal, motorDeArchivo, pedirTranscripcion, type Motor } from "@/lib/transcribir";
import { politicaDe } from "@/core/dominio/motor";
import { rangoYoutube, urlEmbed, mmssDe } from "@/lib/youtube";
import { Ensayo, type EstadoLab } from "@/lib/ensayo/ensayo";
import type { EstadoCanal } from "@/lib/ensayo/canal";
import type { EstadoVisual } from "@/core/sesion/visual";
import type { Segmento } from "@/lib/segmento";
import { EscenarioVisual } from "../estudio/EscenarioVisual";
import { Proyeccion } from "../estudio/Proyeccion";
import { PoliticaVisual } from "../estudio/politicaVisual";
import { Isotipo, Tecla } from "../estudio/comun";
import { MesaPruebas, type EstadoMicro } from "../mesa/MesaPruebas";
import { DiagnosticoEnsayo } from "./DiagnosticoEnsayo";

/**
 * Motor V2 · Ensayo (/vivo?motor=v2). Un escenario grande y limpio que se arma mientras habla una
 * charla de YouTube (audio de esta pestaña), el micrófono, un archivo o un replay LG-26.
 *
 * No monta PanelEnVivo: ni cámara, ni sala, ni QR, ni emisor, ni grabación, ni reels.
 * Los controles del ensayo viven en el escenario: plegar la mesa o entrar en pantalla completa no
 * desmonta el reproductor ni la captura.
 */
const selSesion = (e: EstadoEnsayo) => e;
const selLab = (e: EstadoLab) => e;
const selCanal = (e: EstadoCanal) => e;
const selVisual = (e: EstadoVisual) => e;

export function LaboratorioV2() {
  const [ensayo] = useState(() => new Ensayo());
  useEffect(() => {
    ensayo.montar();
    return () => ensayo.destruir();
  }, [ensayo]);

  const s = useStore(ensayo.sesion, selSesion);
  const lab = useStore(ensayo.lab, selLab);
  const canal = useStore(lab.canal.store, selCanal);
  const visual = useStore(lab.canal.visual, selVisual);
  const metricas = useMetricas();

  const [mesa, setMesa] = useState(false);
  const [videoGrande, setVideoGrande] = useState(true);
  const [diag, setDiag] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const refMarco = useCallback((el: HTMLIFrameElement | null) => ensayo.registrarMarco(el), [ensayo]);
  const refAudio = useCallback((el: HTMLAudioElement | null) => ensayo.registrarAudio(el), [ensayo]);

  // Formulario de YouTube (el iframe vive en el escenario, no en la mesa).
  const [link, setLink] = useState("");
  const [inicio, setInicio] = useState("");
  const [fin, setFin] = useState("");
  const rango = useMemo(() => (link.trim() ? rangoYoutube(link, inicio, fin) : null), [link, inicio, fin]);
  const ocupada = fuenteOcupada(s);
  useEffect(() => {
    if (!ocupada) ensayo.elegirVideo(rango?.ok ? rango.rango : null);
  }, [rango, ocupada, ensayo]);
  const [origenPagina, setOrigenPagina] = useState("");
  useEffect(() => queueMicrotask(() => setOrigenPagina(window.location.origin)), []);

  // Archivo de audio a transcribir (cuesta: se avisa en la mesa).
  const [archivo, setArchivo] = useState<File | null>(null);
  const [motorVoz, setMotorVoz] = useState<Motor>("openai");
  useEffect(() => {
    if (esLocal()) queueMicrotask(() => setMotorVoz("whisper-local"));
  }, []);
  const [transcribiendo, setTranscribiendo] = useState(false);

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "h" || e.key === "H") setMesa((v) => !v);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, []);

  const pantallaCompleta = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void raiz.current?.requestFullscreen?.().catch(() => {});
  };

  /* ---------------- fuentes ---------------- */
  const cargarJson = async (f: File | undefined) => {
    if (!f) return;
    try {
      const segs = segmentosDesdeJson(JSON.parse(await f.text()), "replay");
      if (!segs.length) throw new Error("no trae frases");
      ensayo.cargarReplay(segs, f.name);
    } catch (e) {
      ensayo.log(`JSON inválido: ${(e as Error).message}`, "error");
    }
  };
  const cargarDemo = async () => {
    try {
      const [json, audio] = await Promise.all([
        fetch("/fixtures/charla-demo.json").then((r) => r.json()),
        fetch("/fixtures/charla-demo.mp3").then((r) => (r.ok ? r.blob() : null)),
      ]);
      ensayo.cargarReplay(segmentosDesdeJson(json, "demo"), "charla-demo", audio);
    } catch (e) {
      ensayo.log(`Demo: ${(e as Error).message}`, "error");
    }
  };
  const transcribir = async () => {
    if (!archivo) return;
    setTranscribiendo(true);
    try {
      let segs: Segmento[];
      if (motorVoz === "whisper-local") segs = await pedirTranscripcion(archivo, archivo.name, motorVoz);
      else {
        const prep = await prepararAudio(archivo);
        const partes = await enParalelo(prep.tramos, 3, async (tramo, i) =>
          (await pedirTranscripcion(tramo.wav, `tramo-${i + 1}.wav`, motorVoz)).map((x) => desplazar(x, tramo.desdeMs)),
        );
        segs = partes.flat().map((x, i) => ({ ...x, id: `seg-${i + 1}` }));
      }
      if (!segs.length) throw new Error("no se detectó voz");
      ensayo.cargarReplay(segs, archivo.name, archivo);
    } catch (e) {
      ensayo.log(`Transcripción: ${(e as Error).message}`, "error");
    } finally {
      setTranscribiendo(false);
    }
  };

  const descargar = (datos: unknown, nombre: string) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const descargarRegistro = () => descargar(ensayo.registro(), `ensayo-${s.sesion}.json`);

  const comparar = () => {
    const segs: Segmento[] = s.finales.length ? ensayo.registro().segmentos : [];
    const fuente = segs.length ? segs : null;
    if (!fuente) {
      ensayo.log("Para comparar, primero escuchá una charla o cargá un replay y reproducilo.", "error");
      return;
    }
    if (
      lab.proveedor !== "simulado" &&
      !window.confirm(
        `Una corrida real consume IA: ${fuente.length} frases × 2 corridas (V1 y V2) con ${lab.proveedor}. Se hacen una después de la otra. ¿Seguir?`,
      )
    )
      return;
    void ensayo.comparar(fuente);
  };

  /* ---------------- escenario ---------------- */
  const actual = canal.lienzo.actual ? canal.lienzo.slides[canal.lienzo.actual] : null;
  const foto = visual.foto;
  const hayEscena = Boolean(foto.plano);
  const hayAlgo = hayEscena || Boolean(actual);
  const escuchando = s.estado === "escuchando" || s.estado === "pausada" || s.estado === "drenando";
  const corriendoAB = lab.comparacion.estado === "corriendo";
  const alDibujo = useCallback((m: "3D" | "2D") => ensayo.marcarDegradado(m === "2D"), [ensayo]);
  const escenaVisible = hayEscena
    ? foto.plano === "mapa"
      ? `mapa · ${foto.mapa?.relacion ?? ""}`
      : `${foto.plano}${lab.degradado ? " · 2D" : ""}`
    : actual
      ? actual.rica.estado === "lista"
        ? "slide interactiva"
        : "slide"
      : "—";
  const subtitulo = s.parcial || s.ultimaFrase;

  const micro: EstadoMicro =
    s.fuente !== "micro" ? "inactivo" : s.estado === "preparando" ? "inicio" : s.estado === "drenando" ? "fin" : fuenteOcupada(s) ? "activo" : "inactivo";
  const reproduciendoReplay = (s.fuente === "replay" || s.fuente === "archivo") && s.estado === "escuchando";

  return (
    <div ref={raiz} className="flex h-dvh w-full overflow-hidden bg-[var(--lg-tinta)] text-[var(--lg-papel)]" data-testid="laboratorio-v2">
      {/* Audio del replay o del archivo (el reproductor de la página lo usa como reloj). */}
      <audio ref={refAudio} src={lab.replay?.url ?? undefined} preload="auto" />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* ---------- barra superior ---------- */}
        <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-linea px-4">
          <Isotipo />
          <h1 className="flex items-baseline gap-2 text-[15px] font-medium">
            Motor V2 <span className="text-tinta-3">·</span> <span className="font-light">Ensayo</span>
          </h1>
          <span className="dato hidden text-tinta-3 md:inline">no transmite · no graba</span>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className="boton" onClick={comparar} disabled={ocupada || corriendoAB}>
              Comparar con V1
            </button>
            <a href="/vivo" className="boton" onClick={() => ensayo.destruir()}>
              Volver al estudio
            </a>
            <button type="button" className="boton-fantasma" onClick={pantallaCompleta} aria-label="Pantalla completa">
              ⛶
            </button>
            <button type="button" className="boton-fantasma gap-2" onClick={() => setMesa((v) => !v)} aria-expanded={mesa}>
              Herramientas <Tecla>H</Tecla>
            </button>
          </div>
        </header>

        {/* ---------- escenario ---------- */}
        <div className="relative min-h-0 flex-1" data-testid="escenario-ensayo" data-escena={escenaVisible}>
          <PoliticaVisual.Provider value={{ v2: politicaDe(canal.modo).baseV2 }}>
            {hayEscena ? (
              <EscenarioVisual key={visual.mundo ?? 0} foto={foto} pausa={s.estado === "pausada"} alDibujo={alDibujo} secuencial />
            ) : actual ? (
              <Proyeccion estado={canal.lienzo} paleta={lab.brief.paleta} parciales={canal.parciales} fuenteLista margen={28} />
            ) : null}
          </PoliticaVisual.Provider>

          {!hayAlgo && (
            <div className={`absolute inset-0 grid place-items-center p-6 ${lab.rango ? "md:pr-[min(520px,44%)]" : ""}`}>
              {escuchando || corriendoAB ? (
                <div className="max-w-3xl text-center">
                  <p className="dato mb-4 text-tinta-3">{corriendoAB ? `Comparación · corrida ${lab.comparacion.corrida}` : "Escuchando"}</p>
                  <p className="text-[clamp(22px,3.2vw,44px)] leading-tight font-extralight">
                    {subtitulo || "La primera escena aparece cuando se cierre la primera frase."}
                  </p>
                </div>
              ) : (
                <FuenteInicial
                  link={link}
                  setLink={setLink}
                  inicio={inicio}
                  setInicio={setInicio}
                  fin={fin}
                  setFin={setFin}
                  rango={rango}
                  listo={lab.reproductor.listo}
                  aviso={s.aviso}
                  reconocer={lab.reconocer}
                  vozServidor={Boolean(lab.proveedores?.voz?.servidor)}
                  alReconocer={(r) => ensayo.fijarReconocer(r)}
                  alEscuchar={() => void ensayo.escucharYoutube()}
                  alOtra={() => setMesa(true)}
                  replay={lab.replay}
                  alReplay={() => ensayo.reproducirReplay(lab.replay?.nombre === archivo?.name ? "archivo" : "replay")}
                />
              )}
            </div>
          )}

          {/* Video original: secundario, plegable, nunca encima de sus propios controles. */}
          {lab.rango && origenPagina && (
            <figure
              className={`absolute right-4 bottom-4 z-10 flex flex-col items-end gap-1.5 transition-[width] duration-300 ${videoGrande ? "w-[min(480px,40%)]" : "w-[356px]"}`}
            >
              <figcaption className="flex items-center gap-2 font-mono text-[11px] text-tinta-3">
                <span>
                  Video original · {mmssDe(lab.reproductor.s || lab.rango.inicioS)}
                  {lab.rango.finS !== null ? ` / ${mmssDe(lab.rango.finS)}` : ""}
                </span>
                <button type="button" className="underline-offset-2 hover:text-tinta hover:underline" onClick={() => setVideoGrande((v) => !v)}>
                  {videoGrande ? "achicar" : "agrandar"}
                </button>
              </figcaption>
              <iframe
                ref={refMarco}
                key={`${lab.rango.id}-${lab.rango.inicioS}-${lab.rango.finS}`}
                data-testid="reproductor-youtube"
                title="Video original de la charla"
                className="aspect-video min-h-[200px] w-full rounded-lg border border-linea bg-black"
                src={urlEmbed(lab.rango, origenPagina)}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </figure>
          )}

          {diag && <DiagnosticoEnsayo lab={lab} ensayo={ensayo} alCerrar={() => setDiag(false)} />}
        </div>

        {/* ---------- franja del ensayo: siempre visible, independiente de la mesa ---------- */}
        <footer className="z-20 flex shrink-0 flex-col gap-2 border-t border-linea px-4 py-3">
          {hayAlgo && (
            <p className="min-h-[1.5em] truncate text-center text-[17px] font-light text-tinta-2" aria-live="polite" data-testid="ultima-frase">
              {subtitulo}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-tinta-3">
            <Estado etiqueta="fuente" valor={s.fuente ? `${s.fuente} · ${s.estado}` : "ninguna"} prueba="estado-fuente" />
            <Estado etiqueta="señal" valor={s.senal === "voz" ? "voz" : s.senal === "pista-muda" ? "pista sin voz" : "—"} prueba="senal" />
            <Estado
              etiqueta="director"
              valor={canal.director === "error" ? `error · ${canal.ultimoError ?? ""}` : canal.director}
              prueba="estado-director"
            />
            <Estado etiqueta="escena" valor={escenaVisible} prueba="escena-visible" />
            <Estado etiqueta="motor" valor={`${canal.modo.toUpperCase()} · ${lab.proveedor}`} prueba="motor-activo" />
            {canal.contadores.paginas > 0 && <Estado etiqueta="páginas" valor={String(canal.contadores.paginas)} prueba="paginas" />}
            <div className="ml-auto flex items-center gap-1.5">
              {s.estado === "escuchando" && (
                <button type="button" className="boton h-8" onClick={() => ensayo.pausar()} aria-label="Pausar">
                  <Pausa size={14} /> Pausar
                </button>
              )}
              {s.estado === "pausada" && (
                <button type="button" className="boton h-8" onClick={() => ensayo.reanudar()} aria-label="Reanudar">
                  <Play size={14} /> Reanudar
                </button>
              )}
              {(s.estado === "escuchando" || s.estado === "pausada" || s.estado === "preparando") && (
                <button type="button" className="boton h-8" onClick={() => ensayo.detener("Detenido.")}>
                  Detener
                </button>
              )}
              {corriendoAB && (
                <button type="button" className="boton h-8" onClick={() => ensayo.cancelarComparacion()}>
                  Cancelar comparación
                </button>
              )}
              <button type="button" className="boton-fantasma h-8" onClick={() => ensayo.reiniciar()} disabled={ocupada || corriendoAB} aria-label="Repetir el ensayo desde cero">
                <Reiniciar size={14} />
              </button>
              <button
                type="button"
                className="boton-fantasma h-8"
                onClick={descargarRegistro}
                disabled={!s.finales.length}
                title="Descargar lo escuchado como JSON LG-26"
                aria-label="Descargar lo escuchado (JSON LG-26)"
              >
                <Descargar size={14} /> JSON
              </button>
              <button type="button" className="boton-fantasma h-8" onClick={() => setDiag((v) => !v)} aria-expanded={diag}>
                Diagnóstico
              </button>
            </div>
          </div>
          {(s.aviso || lab.avisoPista) && (
            <p className="text-[12px] text-tinta-2" role="status" data-testid="aviso-ensayo">
              {[s.aviso, lab.avisoPista].filter(Boolean).join(" · ")}
            </p>
          )}
        </footer>
      </main>

      <MesaPruebas
        abierta={mesa}
        alCerrar={() => setMesa(false)}
        ensayo={{
          ocupada: ocupada || corriendoAB,
          microNavegador: true,
          youtube: (
            <FormularioYoutube
              link={link}
              setLink={setLink}
              inicio={inicio}
              setInicio={setInicio}
              fin={fin}
              setFin={setFin}
              rango={rango}
              deshabilitado={ocupada}
            />
          ),
        }}
        fuente={lab.replay?.nombre ?? (s.fuente === "youtube" && lab.rango ? `YouTube · ${lab.rango.id}` : "")}
        segmentos={lab.replay?.segmentos ?? (s.finales.length || null)}
        duracionMs={lab.replay?.duracionMs ?? (s.finales.at(-1)?.endMs ?? 0)}
        audio={archivo ? { nombre: archivo.name, mb: archivo.size / 1024 / 1024 } : null}
        motor={motorVoz}
        alMotor={(m) => setMotorVoz(motorDeArchivo(m))}
        transcribiendo={transcribiendo}
        micro={micro}
        latenciaVoz={null}
        alDemo={() => void cargarDemo()}
        alAudio={(f) => setArchivo(f ?? null)}
        alJson={(f) => void cargarJson(f)}
        alTranscribir={() => void transcribir()}
        alMicro={() => (micro === "activo" ? ensayo.detener("Micrófono detenido.") : ensayo.iniciarMicro())}
        alDescargar={() => (s.finales.length ? descargarRegistro() : undefined)}
        tMs={lab.tMs}
        reproduciendo={reproduciendoReplay}
        velocidad={lab.velocidad}
        alPlay={() => {
          if (s.estado === "escuchando") ensayo.pausar();
          else if (s.estado === "pausada") ensayo.reanudar();
          else ensayo.reproducirReplay(lab.replay?.nombre === archivo?.name ? "archivo" : "replay");
        }}
        alReiniciar={() => ensayo.reiniciar()}
        alVelocidad={(v) => ensayo.fijarVelocidad(v)}
        modo={lab.proveedor}
        alModo={(m) => ensayo.fijarProveedor(m)}
        proveedores={lab.proveedores}
        seguir
        alSeguir={() => {}}
        alVerTodo={() => {}}
        brief={lab.brief}
        alBrief={(b) => ensayo.fijarBrief(b)}
        ultima={null}
        promedioMs={0}
        slides={canal.lienzo.orden.length}
        racha={actual ? actual.racha : null}
        metricas={metricas}
        logs={lab.logs}
      />
    </div>
  );
}

function Estado({ etiqueta, valor, prueba }: { etiqueta: string; valor: string; prueba: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span>{etiqueta}</span>
      <span className="max-w-[28ch] truncate text-tinta" data-testid={prueba}>
        {valor}
      </span>
    </span>
  );
}

type Rango = ReturnType<typeof rangoYoutube> | null;

type PropsFormulario = {
  link: string;
  setLink: (v: string) => void;
  inicio: string;
  setInicio: (v: string) => void;
  fin: string;
  setFin: (v: string) => void;
  rango: Rango;
};

function FormularioYoutube(p: PropsFormulario & { deshabilitado: boolean }) {
  const r = p.rango;
  return (
    <div className="space-y-2">
      <input
        className="campo h-9 w-full"
        type="url"
        inputMode="url"
        aria-label="Link de la charla en YouTube"
        placeholder="https://youtu.be/…?t=72"
        value={p.link}
        disabled={p.deshabilitado}
        onChange={(e) => p.setLink(e.target.value)}
      />
      <div className="flex gap-2">
        <input
          className="campo h-9 min-w-0 flex-1 font-mono"
          aria-label="Inicio (mm:ss)"
          placeholder={r?.ok ? `inicio ${mmssDe(r.rango.inicioS)}` : "inicio mm:ss"}
          value={p.inicio}
          disabled={p.deshabilitado}
          onChange={(e) => p.setInicio(e.target.value)}
        />
        <input
          className="campo h-9 min-w-0 flex-1 font-mono"
          aria-label="Fin (mm:ss, opcional)"
          placeholder="fin mm:ss (opcional)"
          value={p.fin}
          disabled={p.deshabilitado}
          onChange={(e) => p.setFin(e.target.value)}
        />
      </div>
      {r && !r.ok && (
        <p className="text-[12px] text-tinta-2" role="alert">
          {r.motivo}
        </p>
      )}
      {r?.ok && (
        <p className="font-mono text-[11px] text-tinta-3" data-testid="rango-youtube">
          {r.rango.id} · {mmssDe(r.rango.inicioS)} → {r.rango.finS !== null ? mmssDe(r.rango.finS) : "fin del video"}
        </p>
      )}
    </div>
  );
}

function FuenteInicial(
  p: PropsFormulario & {
    listo: boolean;
    aviso: string | null;
    reconocer: "navegador" | "servidor";
    vozServidor: boolean;
    alReconocer: (r: "navegador" | "servidor") => void;
    alEscuchar: () => void;
    alOtra: () => void;
    replay: EstadoLab["replay"];
    alReplay: () => void;
  },
) {
  const valido = p.rango?.ok === true;
  return (
    <div className="w-full max-w-xl">
      <p className="dato mb-3 text-tinta-3">Fuente</p>
      <h2 className="mb-6 text-[clamp(26px,3.4vw,44px)] leading-[1.05] font-extralight tracking-tight">Pegá una charla. Mirá cómo se arma mientras habla.</h2>
      <FormularioYoutube {...p} deshabilitado={false} />
      {p.vozServidor && (
        <label className="mt-3 flex items-center gap-2 text-[12px] text-tinta-2">
          <input type="checkbox" checked={p.reconocer === "servidor"} onChange={(e) => p.alReconocer(e.target.checked ? "servidor" : "navegador")} />
          Reconocer en el servidor (se envía el audio de la pestaña a /api/transcribir)
        </label>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className="boton-primario" disabled={!valido} onClick={p.alEscuchar}>
          Escuchar esta pestaña
        </button>
        {p.replay && (
          <button type="button" className="boton" onClick={p.alReplay}>
            Reproducir {p.replay.nombre}
          </button>
        )}
        <button type="button" className="boton-fantasma" onClick={p.alOtra}>
          Micrófono, archivo o JSON
        </button>
      </div>
      <p className="mt-4 text-[12px] leading-relaxed text-tinta-3">
        Chrome de escritorio: en el diálogo elegí <b className="font-medium text-tinta-2">Esta pestaña</b> y dejá prendido{" "}
        <b className="font-medium text-tinta-2">Compartir audio de la pestaña</b>. No se envía la imagen ni se mezcla el micrófono.
        {valido && !p.listo ? " Cargando el reproductor…" : ""}
      </p>
      {p.aviso && (
        <p className="mt-3 text-[13px] text-tinta" role="alert" data-testid="aviso-fuente">
          {p.aviso}
        </p>
      )}
    </div>
  );
}
