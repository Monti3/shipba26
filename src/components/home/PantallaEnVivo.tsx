import { Generado, Reel } from "@/design/icons";

/**
 * Vista previa del escenario: lo que ve la sala mientras alguien habla.
 * Panel de cristal oscuro sobre el aura (texto blanco, contraste alto).
 */
export function PantallaEnVivo() {
  return (
    <figure aria-label="Así se ve una charla en vivo con LiveGuide" className="relative">
      <div className="glass-oscuro overflow-hidden rounded-[28px]">
        <div className="flex items-center justify-between border-b border-linea px-5 py-3.5">
          <span className="dato flex items-center gap-2 text-tinta">
            <span className="size-1.5 rounded-full bg-vivo" />
            En vivo · 06:41
          </span>
          <span className="dato text-tinta-3">Cirugía cardíaca · idea 03/07</span>
        </div>

        <div className="grid gap-6 px-5 pt-6 pb-5 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div>
            <span className="dato inline-flex items-center gap-1.5 rounded-full border border-menta/40 px-2.5 py-1 text-menta">
              <Generado size={13} />
              Generado en 14 s
            </span>
            <p className="mt-4 text-[26px] leading-[1.05] font-light tracking-[-0.03em] md:text-[30px]">
              El bypass le abre a la sangre un camino nuevo.
            </p>
            <div className="mt-6">
              <div className="dato flex justify-between text-tinta-3">
                <span>Obstrucción</span>
                <span className="text-tinta">70 %</span>
              </div>
              <div className="relative mt-2.5 h-1 rounded-full bg-white/12">
                <div className="h-full w-[70%] rounded-full bg-menta" />
                <span className="absolute top-1/2 left-[70%] size-4 -translate-1/2 rounded-full bg-tinta shadow-[0_0_0_5px_rgb(46_255_176/0.25)]" />
              </div>
            </div>
          </div>

          <svg viewBox="0 0 320 200" className="w-full" role="img" aria-label="Diagrama: el injerto rodea la placa que tapa la arteria">
            <defs>
              <pattern id="grilla" width="16" height="16" patternUnits="userSpaceOnUse">
                <path d="M16 0H0V16" fill="none" stroke="rgb(255 255 255 / 0.06)" />
              </pattern>
            </defs>
            <rect width="320" height="200" fill="url(#grilla)" />
            <path d="M14 132 H306" stroke="#f3f6f8" strokeWidth="10" strokeLinecap="round" opacity="0.9" />
            <rect x="148" y="120" width="24" height="24" rx="12" fill="#ff4d6d" />
            <path d="M88 132 C 100 40 220 40 232 132" fill="none" stroke="#2effb0" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" />
            <circle cx="128" cy="66" r="3.5" fill="#f3f6f8" />
            <circle cx="160" cy="56" r="3.5" fill="#f3f6f8" />
            <circle cx="192" cy="66" r="3.5" fill="#f3f6f8" />
            <g fontFamily="var(--font-martian)" fontSize="9" letterSpacing="0.5" fill="#a3acba">
              <text x="14" y="168">ARTERIA</text>
              <text x="136" y="168" fill="#ff4d6d">PLACA</text>
              <text x="232" y="40" fill="#2effb0">INJERTO</text>
            </g>
          </svg>
        </div>

        <div className="flex items-end justify-between gap-4 border-t border-linea px-5 py-4">
          <p className="text-[17px] leading-snug font-light text-tinta-2">
            …lo que hacemos es{" "}
            <span className="font-medium text-tinta underline decoration-lima decoration-2 underline-offset-[6px]">
              puentear
            </span>{" "}
            la obstrucción
          </p>
          <span className="dato shrink-0 text-tinta-3">1.284 consumos</span>
        </div>
      </div>

      <figcaption className="glass-oscuro mt-4 ml-6 inline-flex items-center gap-3 rounded-2xl py-3 pr-5 pl-3">
        <span className="grid size-10 place-items-center rounded-xl bg-lima text-noche">
          <Reel size={20} />
        </span>
        <span>
          <span className="dato block text-lima">Reel nuevo · hace 8 s</span>
          <span className="mt-0.5 block text-[15px] font-normal">Le abren el pecho para esquivar un tapón</span>
        </span>
      </figcaption>
    </figure>
  );
}
