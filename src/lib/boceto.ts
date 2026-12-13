import type { Slide } from "./lienzo";

/**
 * Boceto inmediato de la slide: un dibujo de líneas que se arma solo apenas el director
 * decide la idea, mientras el artista escribe la escena. No usa IA ni three.js: sale del
 * tipo, los puntos y el dato que ya vinieron en la lectura. Nunca agrega texto propio.
 *
 * Ocupa la misma zona que la escena del kit (a la derecha), así el reemplazo no salta.
 */

const W = 720;
const H = 560;

type Datos = Pick<Slide, "tipo" | "puntos" | "dato"> & { id?: string };

const escapar = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const corto = (s: string, max = 72) => {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const c = t.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return `${i > max * 0.6 ? c.slice(0, i) : c}…`;
};

const seg = (n: number) => `${n.toFixed(2)}s`;

/** Trazo que se dibuja solo. */
const trazo = (forma: string, demora: number, color = "var(--cian)") =>
  `<${forma} class="bz-t" pathLength="1" stroke="${color}" style="animation-delay:${seg(demora)}"/>`;

const etiqueta = (texto: string, x: number, y: number, demora: number, n?: number) =>
  `<div class="bz-e" style="left:${x}px;top:${y}px;animation-delay:${seg(demora)}">${
    n === undefined ? "" : `<b>${String(n).padStart(2, "0")}</b>`
  }${escapar(corto(texto))}</div>`;

/** Luz que recorre un camino sin parar. */
const viajera = (camino: string, dura: number, demora: number) =>
  `<i class="bz-v" style="offset-path:path('${camino}');animation-duration:${seg(dura)};animation-delay:${seg(demora)}"></i>`;

const svg = (contenido: string) =>
  `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="none" stroke-width="2" stroke-linecap="round">${contenido}</svg>`;

/** Pasos en orden: estaciones unidas por un camino que se recorre. */
function proceso(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const paso = (W - 160) / (n - 1);
  const nodos = Array.from({ length: n }, (_, i) => ({ x: 80 + i * paso, y: i % 2 ? 330 : 190 }));
  const camino = nodos.reduce((d, p, i) => {
    if (!i) return `M${p.x} ${p.y}`;
    const a = nodos[i - 1];
    const m = (a.x + p.x) / 2;
    return `${d} C${m} ${a.y} ${m} ${p.y} ${p.x} ${p.y}`;
  }, "");
  return (
    svg(
      trazo(`path d="${camino}"`, 0.1) +
        nodos
          .map(
            (p, i) =>
              `<circle class="bz-f" cx="${p.x}" cy="${p.y}" r="44"/>` +
              trazo(`circle cx="${p.x}" cy="${p.y}" r="44"`, 0.25 + i * 0.22, "var(--acento2)") +
              `<circle class="bz-p" cx="${p.x}" cy="${p.y}" r="11" style="animation-delay:${seg(1 + i * 0.6)};animation-duration:${seg(n * 0.6)}"/>`,
          )
          .join(""),
    ) +
    viajera(camino, n * 0.9, 1) +
    puntos.map((t, i) => etiqueta(t, nodos[i].x, nodos[i].y + 62, 0.5 + i * 0.22, i + 1)).join("")
  );
}

/** Algo que funciona por dentro: coronas que giran encastradas. */
function mecanismo(puntos: string[]) {
  const cx = puntos.length ? 230 : W / 2;
  const cy = 270;
  const corona = (r: number, dientes: number, color: string, dura: number, inversa: boolean, demora: number) =>
    `<g class="bz-g" style="transform-origin:${cx}px ${cy}px;animation-duration:${dura}s${inversa ? ";animation-direction:reverse" : ""}">` +
    trazo(`circle cx="${cx}" cy="${cy}" r="${r}"`, demora, color) +
    Array.from({ length: dientes }, (_, i) => {
      const a = (i / dientes) * Math.PI * 2;
      const p = (d: number) => `${(cx + Math.cos(a) * d).toFixed(1)} ${(cy + Math.sin(a) * d).toFixed(1)}`;
      return trazo(`path d="M${p(r)} L${p(r + 14)}"`, demora + 0.3 + i * 0.02, color);
    }).join("") +
    "</g>";
  const y = (i: number) => cy + (i - (puntos.length - 1) / 2) * 104;
  return (
    svg(
      corona(190, 28, "var(--cian)", 40, false, 0.1) +
        corona(126, 18, "var(--acento2)", 26, true, 0.35) +
        corona(62, 10, "var(--acento)", 16, false, 0.6) +
        `<circle class="bz-p" cx="${cx}" cy="${cy}" r="16" style="animation-delay:1s"/>` +
        puntos.map((_, i) => trazo(`path d="M${cx + 206} ${y(i)} H472"`, 0.8 + i * 0.2, "var(--texto3)")).join(""),
    ) + puntos.map((t, i) => `${etiqueta(t, 488, y(i), 0.95 + i * 0.2).replace("bz-e", "bz-e bz-l")}`).join("")
  );
}

/** Lo mismo, visto por capas: placas apiladas con una luz que las atraviesa. */
function capas(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const cx = puntos.length ? 220 : W / 2;
  const y = (i: number) => 270 + (i - (n - 1) / 2) * 104;
  const placa = (i: number) => `M${cx} ${y(i) - 52} L${cx + 180} ${y(i)} L${cx} ${y(i) + 52} L${cx - 180} ${y(i)} Z`;
  const colores = ["var(--cian)", "var(--acento2)", "var(--acento)", "var(--texto2)"];
  return (
    svg(
      Array.from({ length: n }, (_, k) => n - 1 - k)
        .map((i) => `<path class="bz-f" d="${placa(i)}"/>${trazo(`path d="${placa(i)}"`, 0.1 + i * 0.2, colores[i % colores.length])}`)
        .join("") + puntos.map((_, i) => trazo(`path d="M${cx + 188} ${y(i)} H472"`, 0.6 + i * 0.2, "var(--texto3)")).join(""),
    ) +
    viajera(`M${cx} ${y(0) - 90} V${y(n - 1) + 90}`, 3, 1) +
    puntos.map((t, i) => etiqueta(t, 488, y(i), 0.75 + i * 0.2).replace("bz-e", "bz-e bz-l")).join("")
  );
}

/** Dos cosas en la balanza. Se mece sin decidir: no dice cuál gana, porque todavía no se sabe. */
function comparacion(puntos: string[]) {
  const cx = W / 2;
  return (
    svg(
      trazo(`path d="M${cx} 150 V400 M${cx - 70} 400 H${cx + 70}"`, 0.1, "var(--texto3)") +
        `<g class="bz-b" style="transform-origin:${cx}px 150px">` +
        trazo(`path d="M${cx - 220} 150 H${cx + 220}"`, 0.3, "var(--texto2)") +
        trazo(`path d="M${cx - 220} 150 V200 M${cx - 290} 290 H${cx - 150}"`, 0.5, "var(--cian)") +
        trazo(`circle cx="${cx - 220}" cy="245" r="45"`, 0.6, "var(--cian)") +
        trazo(`path d="M${cx + 220} 150 V200 M${cx + 150} 290 H${cx + 290}"`, 0.5, "var(--acento)") +
        trazo(`rect x="${cx + 175}" y="200" width="90" height="90" rx="10"`, 0.6, "var(--acento)") +
        "</g>" +
        `<circle class="bz-p" cx="${cx}" cy="150" r="10" style="animation-delay:.9s"/>`,
    ) + fila(puntos, 440)
  );
}

/** La cifra que se dijo, grande. El arco solo mide algo si es un porcentaje. */
function cifra(dato: NonNullable<Slide["dato"]>, puntos: string[] = []) {
  const cx = W / 2;
  const cy = puntos.length ? 190 : 250;
  const r = puntos.length ? 170 : 200;
  const m = dato.valor.trim().match(/^(\d{1,3}(?:[.,]\d+)?)\s*%$/);
  const parte = m ? Number(m[1].replace(",", ".")) / 100 : null;
  const valor = corto(dato.valor, 24);
  const tam = valor.length <= 4 ? 136 : valor.length <= 7 ? 92 : valor.length <= 12 ? 56 : 36;
  return (
    svg(
      `<g class="bz-g" style="transform-origin:${cx}px ${cy}px;animation-duration:30s"><circle cx="${cx}" cy="${cy}" r="${r + 26}" stroke="var(--texto3)" stroke-dasharray="2 12"/></g>` +
        `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="var(--linea)" stroke-width="10"/>` +
        (parte !== null && parte <= 1
          ? `<circle class="bz-a" cx="${cx}" cy="${cy}" r="${r}" pathLength="1" stroke="var(--acento)" stroke-width="10" style="--hasta:${(1 - parte).toFixed(4)};transform-origin:${cx}px ${cy}px"/>`
          : trazo(`circle cx="${cx}" cy="${cy}" r="${r}"`, 0.1, "var(--acento)")),
    ) +
    `<div class="bz-n" style="top:${cy}px;font-size:${tam}px">${escapar(valor)}</div>` +
    (dato.etiqueta.trim() ? etiqueta(dato.etiqueta, cx, cy + r + 40, 0.6) : "") +
    (puntos.length ? fila(puntos, 480) : "")
  );
}

/** Anécdota u opinión: una voz, sin diagrama. */
function relato(puntos: string[]) {
  const barras = 25;
  return (
    svg(
      Array.from({ length: barras }, (_, i) => {
        const x = 60 + (i * (W - 120)) / (barras - 1);
        const alto = 30 + 100 * Math.abs(Math.sin(i * 0.9) * Math.sin((i / (barras - 1)) * Math.PI));
        return `<path class="bz-o" d="M${x} ${250 - alto} V${250 + alto}" stroke="var(--acento2)" style="transform-origin:${x}px 250px;animation-delay:${seg((i % 9) * 0.13)}"/>`;
      }).join(""),
    ) + fila(puntos, 420)
  );
}

/** Un relato con momentos: una línea que avanza, sin numerarlos como si fueran pasos. */
function momentos(puntos: string[]) {
  const x = (i: number) => (W * (i + 0.5)) / puntos.length;
  const y = (i: number) => 300 - i * 45;
  const camino = `M20 ${y(0) + 25} ${puntos.map((_, i) => `L${x(i)} ${y(i)}`).join(" ")} L${W - 10} ${y(puntos.length - 1) - 25}`;
  return (
    svg(
      trazo(`path d="${camino}"`, 0.1, "var(--acento2)") +
        puntos
          .map(
            (_, i) =>
              `<circle class="bz-f" cx="${x(i)}" cy="${y(i)}" r="15"/>` +
              trazo(`circle cx="${x(i)}" cy="${y(i)}" r="15"`, 0.3 + i * 0.25, "var(--acento)"),
          )
          .join(""),
    ) +
    viajera(camino, 5, 1) +
    puntos.map((t, i) => etiqueta(t, x(i), y(i) + 34, 0.5 + i * 0.25)).join("")
  );
}

/** Puntos en una fila, cuando el dibujo no tiene un lugar propio para cada uno. */
const fila = (puntos: string[], y: number) =>
  puntos.map((t, i) => etiqueta(t, (W * (i + 0.5)) / puntos.length, y, 0.7 + i * 0.15)).join("");

/** Ideas como columnas tipográficas que suben una tras otra (sin diagrama). */
function columnas(puntos: string[]) {
  const n = Math.max(2, puntos.length);
  const ancho = (W - 40) / n;
  return (
    svg(
      Array.from({ length: n }, (_, i) => {
        const x = 20 + i * ancho;
        return trazo(`path d="M${x + 8} 120 V440"`, 0.1 + i * 0.18, i % 2 ? "var(--cian)" : "var(--acento)");
      }).join(""),
    ) +
    puntos
      .map(
        (t, i) =>
          `<div class="bz-c" style="left:${20 + i * ancho + 24}px;width:${ancho - 40}px;animation-delay:${seg(0.3 + i * 0.18)}"><b>${String(i + 1).padStart(2, "0")}</b>${escapar(corto(t, 80))}</div>`,
      )
      .join("")
  );
}

/** Ondas concéntricas: la idea se expande y cada punto es un anillo más. */
function ondas(puntos: string[]) {
  const cx = 200;
  const cy = 280;
  const n = Math.max(3, puntos.length);
  return (
    svg(
      Array.from({ length: n }, (_, i) => {
        const r = 50 + i * 55;
        return `<circle class="bz-r" cx="${cx}" cy="${cy}" r="${r}" stroke="${["var(--acento)", "var(--acento2)", "var(--cian)", "var(--texto3)"][i % 4]}" style="transform-origin:${cx}px ${cy}px;animation-delay:${seg(i * 0.5)}"/>` +
          trazo(`circle cx="${cx}" cy="${cy}" r="${r}"`, 0.1 + i * 0.2, "var(--linea)");
      }).join("") +
        puntos.map((_, i) => trazo(`path d="M${cx + 50 + i * 55} ${cy} Q${380} ${150 + i * 110} 452 ${150 + i * 110}"`, 0.6 + i * 0.2, "var(--texto3)")).join(""),
    ) + puntos.map((t, i) => etiqueta(t, 468, 150 + i * 110, 0.8 + i * 0.2).replace("bz-e", "bz-e bz-l")).join("")
  );
}

/** Red de nodos: cada punto se conecta con los demás, como una constelación. */
function red(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const pos = [
    { x: 150, y: 150 },
    { x: 560, y: 120 },
    { x: 600, y: 400 },
    { x: 180, y: 420 },
  ].slice(0, n);
  const lineas: string[] = [];
  pos.forEach((a, i) =>
    pos.forEach((b, j) => {
      if (j > i) lineas.push(trazo(`path d="M${a.x} ${a.y} L${b.x} ${b.y}"`, 0.2 + (i + j) * 0.1, "var(--texto3)"));
    }),
  );
  return (
    svg(
      lineas.join("") +
        pos
          .map(
            (p, i) =>
              `<circle class="bz-p" cx="${p.x}" cy="${p.y}" r="9" style="animation-delay:${seg(0.4 + i * 0.3)}"/>` +
              trazo(`rect x="${p.x - 22}" y="${p.y - 22}" width="44" height="44" rx="12"`, 0.3 + i * 0.15, i % 2 ? "var(--cian)" : "var(--acento)"),
          )
          .join(""),
    ) +
    pos.map((a, i) => viajera(`M${a.x} ${a.y} L${pos[(i + 1) % pos.length].x} ${pos[(i + 1) % pos.length].y}`, 2.6, 1 + i * 0.4)).join("") +
    puntos.map((t, i) => etiqueta(t, pos[i].x, pos[i].y + 40, 0.6 + i * 0.15)).join("")
  );
}

/** Escalera: cada punto sube un escalón. */
function escalera(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const paso = (W - 80) / n;
  const camino = Array.from({ length: n }, (_, i) => `${i ? "" : "M40 470 "}V${430 - i * 95} H${40 + (i + 1) * paso}`).join(" ");
  return (
    svg(
      trazo(`path d="${camino}"`, 0.1, "var(--acento2)") +
        Array.from({ length: n }, (_, i) => `<circle class="bz-p" cx="${40 + (i + 0.5) * paso}" cy="${430 - i * 95}" r="9" style="animation-delay:${seg(0.8 + i * 0.4)}"/>`).join(""),
    ) +
    viajera(camino, n * 1.1, 1) +
    puntos.map((t, i) => etiqueta(t, 40 + (i + 0.5) * paso, 448 - i * 95, 0.5 + i * 0.22, i + 1)).join("")
  );
}

/** Ciclo: los pasos dan la vuelta y vuelven a empezar. */
function ciclo(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const cx = W / 2;
  const cy = 270;
  const r = 180;
  const nodos = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  const aro = `M${cx} ${cy - r} A${r} ${r} 0 1 1 ${cx - 0.1} ${cy - r}`;
  return (
    svg(
      trazo(`path d="${aro}"`, 0.1, "var(--texto3)") +
        nodos
          .map(
            (p, i) =>
              `<circle class="bz-f" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="26"/>` +
              trazo(`circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="26"`, 0.3 + i * 0.2, i % 2 ? "var(--cian)" : "var(--acento)"),
          )
          .join(""),
    ) +
    viajera(aro, 6, 1) +
    viajera(aro, 6, 4) +
    puntos.map((t, i) => etiqueta(t, nodos[i].x, nodos[i].y + 36, 0.5 + i * 0.2, i + 1)).join("")
  );
}

/** Versus: dos mitades que se enfrentan. */
function versus(puntos: string[]) {
  const izq = puntos.filter((_, i) => i % 2 === 0);
  const der = puntos.filter((_, i) => i % 2 === 1);
  return (
    svg(
      trazo(`path d="M${W / 2} 60 V500"`, 0.1, "var(--texto3)") +
        trazo(`rect x="60" y="120" width="240" height="300" rx="22"`, 0.3, "var(--cian)") +
        trazo(`rect x="${W - 300}" y="120" width="240" height="300" rx="22"`, 0.45, "var(--acento)") +
        `<circle class="bz-p" cx="${W / 2}" cy="270" r="12" style="animation-delay:.9s"/>`,
    ) +
    `<div class="bz-vs" style="animation-delay:.6s">vs</div>` +
    izq.map((t, i) => etiqueta(t, 180, 180 + i * 110, 0.6 + i * 0.2)).join("") +
    der.map((t, i) => etiqueta(t, W - 180, 180 + i * 110, 0.7 + i * 0.2)).join("")
  );
}

/** Barras que crecen: el dato como proporción visible. */
function barras(dato: NonNullable<Slide["dato"]>) {
  const valor = corto(dato.valor, 24);
  return (
    svg(
      Array.from({ length: 9 }, (_, i) => {
        const x = 70 + i * 66;
        const alto = 40 + Math.abs(Math.sin(i * 1.3 + 0.4)) * 150 + (i === 6 ? 70 : 0);
        return `<rect class="bz-h" x="${x}" y="${480 - alto}" width="40" height="${alto}" rx="6" fill="${i === 6 ? "var(--acento)" : "color-mix(in srgb,var(--texto) 14%,transparent)"}" style="transform-origin:${x}px 480px;animation-delay:${seg(i * 0.07)}"/>`;
      }).join("") + trazo(`path d="M40 480 H${W - 40}"`, 0.1, "var(--texto3)"),
    ) +
    `<div class="bz-n" style="top:90px;font-size:${valor.length <= 6 ? 110 : 64}px">${escapar(valor)}</div>` +
    (dato.etiqueta.trim() ? etiqueta(dato.etiqueta, W / 2, 510, 0.6) : "")
  );
}

/** Semilla estable por slide: dos slides seguidas casi nunca eligen el mismo dibujo. */
const semilla = (id = "") => {
  // Slides consecutivas (s1, s2, s3…) rotan el catálogo: dos seguidas nunca repiten dibujo.
  const n = Number(id.match(/\d+/)?.[0]);
  if (Number.isFinite(n)) return n;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
const elegir = <T,>(opciones: T[], id?: string) => opciones[semilla(id) % opciones.length];

/** Pone una clave estable (data-k) a cada pieza del dibujo, así el morph en vivo sabe qué conservar. */
function conClaves(html: string): string {
  let i = 0;
  return html.replace(/<(circle|path|rect|g|i|div)(?=[\s>])(?![^>]*data-k)/g, (m) => `${m} data-k="k${i++}"`);
}

/**
 * Elige el dibujo por tipo de idea y lo varía por slide (no siempre el mismo gráfico).
 * `v2` se mantiene por compatibilidad: hoy ambos caminos usan el catálogo completo.
 */
export function boceto({ tipo, puntos, dato, id }: Datos, v2 = false): string {
  const p = puntos
    .map((t) => (v2 ? t.trim() : corto(t, 52)))
    .filter(Boolean)
    .slice(0, 4);
  let forma: string;
  let dibujo: string;
  if (tipo === "dato" && dato?.valor.trim()) {
    forma = elegir(["cifra", "barras"], id);
    dibujo = forma === "cifra" ? cifra(dato, p) : barras(dato);
  } else {
    const opciones: Record<string, Array<[string, (p: string[]) => string]>> = {
      proceso: [["proceso", proceso], ["escalera", escalera], ["ciclo", ciclo]],
      mecanismo: [["mecanismo", mecanismo], ["capas", capas], ["ondas", ondas]],
      comparacion: [["versus", versus], ["comparacion", comparacion]],
      historia: [["momentos", p.length > 1 ? momentos : relato], ["relato", relato]],
      opinion: [["relato", relato], ["columnas", columnas]],
    };
    const lista = opciones[tipo] ?? [["columnas", columnas], ["red", red], ["ondas", ondas], ["escalera", escalera]];
    const [f, fn] = elegir(lista, id);
    forma = f;
    dibujo = fn(p);
  }
  return `<div class="bz" data-forma="${forma}" aria-hidden="true">${conClaves(dibujo)}</div>`;
}

export const BOCETO_CSS = `
.bz{position:absolute;left:520px;top:72px;width:${W}px;height:${H}px}
.bz svg{position:absolute;inset:0;overflow:visible}
.bz-t{stroke-dasharray:1;stroke-dashoffset:1;animation:bzT .9s cubic-bezier(.4,0,.2,1) forwards}
.bz-f{fill:var(--fondo)}
.bz-p{fill:var(--acento);transform-box:fill-box;transform-origin:center;opacity:0;animation:bzP 1.8s ease-in-out infinite}
.bz-g{animation:bzG linear infinite}
.bz-b{animation:bzB 5s 1.2s ease-in-out infinite}
.bz-a{stroke-dasharray:1;stroke-dashoffset:1;transform:rotate(-90deg);animation:bzA 1.4s .1s cubic-bezier(.2,.8,.2,1) forwards}
.bz-o{animation:bzO 1.5s ease-in-out infinite}
.bz-v{position:absolute;left:0;top:0;width:12px;height:12px;border-radius:50%;background:var(--acento);opacity:0;animation:bzV linear infinite}
.bz-e{position:absolute;width:176px;transform:translateX(-50%);text-align:center;font-size:20px;line-height:1.25;color:var(--texto);opacity:0;animation:bzI .6s forwards}
.bz-e b{display:block;margin-bottom:4px;font:400 13px var(--mono);color:var(--acento)}
.bz-l{width:232px;text-align:left;transform:translateY(-50%)}
.bz-n{position:absolute;left:0;right:0;transform:translateY(-50%);text-align:center;line-height:1;font-weight:200;letter-spacing:-.04em;opacity:0;animation:bzI .6s .2s forwards}
.bz-c{position:absolute;top:150px;font-size:24px;line-height:1.3;color:var(--texto);opacity:0;transform:translateY(24px);animation:bzS .8s cubic-bezier(.22,1,.36,1) forwards}
.bz-c b{display:block;margin-bottom:10px;font:400 13px var(--mono);color:var(--acento)}
.bz-r{opacity:0;animation:bzR 3s ease-out infinite}
.bz-h{transform:scaleY(0);animation:bzH 1s cubic-bezier(.22,1,.36,1) forwards}
.bz-vs{position:absolute;left:0;right:0;top:250px;text-align:center;font:400 22px var(--mono);text-transform:uppercase;letter-spacing:.2em;color:var(--texto2);opacity:0;animation:bzI .6s forwards}
@keyframes bzS{to{opacity:1;transform:none}}
@keyframes bzR{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(1.25)}}
@keyframes bzH{to{transform:scaleY(1)}}
@keyframes bzT{to{stroke-dashoffset:0}}
@keyframes bzA{to{stroke-dashoffset:var(--hasta)}}
@keyframes bzI{to{opacity:1}}
@keyframes bzP{0%,100%{opacity:.25;transform:scale(.8)}35%{opacity:1;transform:scale(1.15)}}
@keyframes bzG{to{transform:rotate(360deg)}}
@keyframes bzB{0%,100%{transform:rotate(0)}25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
@keyframes bzO{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}
@keyframes bzV{0%{offset-distance:0%;opacity:0}12%,88%{opacity:1}100%{offset-distance:100%;opacity:0}}
@media (prefers-reduced-motion:reduce){.bz *{animation-duration:.01s!important;animation-delay:0s!important;animation-iteration-count:1!important}.bz-p,.bz-v{animation:none!important}.bz-p{opacity:1}}
`;
