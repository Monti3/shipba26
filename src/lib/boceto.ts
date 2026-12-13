import type { Dibujo } from "@/core/dominio/dibujo";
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

type Datos = Pick<Slide, "tipo" | "puntos" | "dato" | "dibujo"> & { id?: string };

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
const trazo = (forma: string, demora: number, color = "var(--cian)", clave = "") =>
  `<${forma}${clave && ` data-k="${clave}"`} class="bz-t" pathLength="1" stroke="${color}" style="animation-delay:${seg(demora)}"/>`;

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
  const n = puntos.length || 3;
  const paso = n > 1 ? (W - 160) / (n - 1) : 0;
  const nodos = Array.from({ length: n }, (_, i) => ({ x: n > 1 ? 80 + i * paso : W / 2, y: i % 2 ? 330 : 190 }));
  const camino = nodos.reduce((d, p, i) => {
    if (!i) return `M${p.x} ${p.y}`;
    const a = nodos[i - 1];
    const m = (a.x + p.x) / 2;
    return `${d} C${m} ${a.y} ${m} ${p.y} ${p.x} ${p.y}`;
  }, "");
  return (
    svg(
      nodos
        .slice(1)
        .map((p, i) => {
          const a = nodos[i];
          const m = (a.x + p.x) / 2;
          return trazo(`path d="M${a.x} ${a.y} C${m} ${a.y} ${m} ${p.y} ${p.x} ${p.y}"`, 0.1 + i * 0.2);
        })
        .join("") +
        nodos
          .map(
            (p, i) =>
              `<circle class="bz-f" cx="${p.x}" cy="${p.y}" r="44"/>` +
              trazo(`circle cx="${p.x}" cy="${p.y}" r="44"`, 0.25 + i * 0.22, "var(--acento2)") +
              `<circle class="bz-p" cx="${p.x}" cy="${p.y}" r="11" style="animation-delay:${seg(1 + i * 0.6)};animation-duration:${seg(n * 0.6)}"/>`,
          )
          .join(""),
    ) +
    (n > 1 ? viajera(camino, n * 0.9, 1) : "") +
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
        .map((i) => `<path data-k="f${i}" class="bz-f" d="${placa(i)}"/>${trazo(`path d="${placa(i)}"`, 0.1 + i * 0.2, colores[i % colores.length], `t${i}`)}`)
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
function cifra(dato: NonNullable<Slide["dato"]>, puntos: string[]) {
  const cx = W / 2;
  const cy = 190;
  const r = 170;
  const m = dato.valor.trim().match(/^(\d{1,3}(?:[.,]\d+)?)\s*%$/);
  const parte = m ? Number(m[1].replace(",", ".")) / 100 : null;
  const valor = corto(dato.valor, 24);
  const tam = valor.length <= 4 ? 116 : valor.length <= 7 ? 80 : valor.length <= 12 ? 48 : 32;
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
    fila(puntos, 480)
  );
}

/** Una idea y lo que cuelga de ella. */
function concepto(puntos: string[]) {
  const n = Math.max(3, puntos.length);
  const cx = W / 2;
  const cy = 250;
  const sat = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
    return { x: cx + Math.cos(a) * 250, y: cy + Math.sin(a) * 165 };
  });
  return (
    svg(
      sat.map((p, i) => trazo(`path d="M${cx} ${cy} L${p.x.toFixed(1)} ${p.y.toFixed(1)}"`, 0.3 + i * 0.15, "var(--texto3)")).join("") +
        sat
          .map(
            (p, i) =>
              `<circle class="bz-f" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="34"/>` +
              trazo(`circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="34"`, 0.5 + i * 0.15, i % 2 ? "var(--cian)" : "var(--acento2)"),
          )
          .join("") +
        `<circle data-k="cf" class="bz-f" cx="${cx}" cy="${cy}" r="70"/>` +
        trazo(`circle cx="${cx}" cy="${cy}" r="70"`, 0.1, "var(--acento)", "ct") +
        `<circle class="bz-p" cx="${cx}" cy="${cy}" r="18" style="animation-delay:.8s"/>`,
    ) +
    sat.map((p, i) => viajera(`M${cx} ${cy} L${p.x.toFixed(1)} ${p.y.toFixed(1)}`, 2.4, 1 + i * 0.5)).join("") +
    puntos.map((t, i) => etiqueta(t, sat[i].x, sat[i].y + 48, 0.7 + i * 0.15)).join("")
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
  const n = puntos.length;
  const p = [`20 ${y(0) + 25}`, ...puntos.map((_, i) => `${x(i)} ${y(i)}`), `${W - 10} ${y(n - 1) - 25}`];
  const camino = `M${p.join(" L")}`;
  return (
    svg(
      p
        .slice(1)
        .map((b, i) => trazo(`path d="M${p[i]} L${b}"`, 0.1 + i * 0.2, "var(--acento2)", i === n ? "fin" : `m${i}`))
        .join("") +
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

/* ---------------- formas de la idea ---------------- */
// Cada punto tiene su lugar: no hay nodos vacíos, y lo que se suma no mueve de más a lo que ya está.

const COLORES = ["var(--cian)", "var(--acento2)", "var(--acento)", "var(--coral)"];
const r1 = (n: number) => n.toFixed(1);

/** Punto que recorre un camino cerrado sin apagarse. */
const satelite = (camino: string, color: string, tam: number, dura: number, clave: string) =>
  `<i data-k="${clave}" class="bz-s" style="offset-path:path('${camino}');width:${tam}px;height:${tam}px;background:${color};animation-duration:${dura}s,.6s"></i>`;

/** Como `fila`, con el color de lo que nombra. */
const filaDeColor = (puntos: string[], y: number) =>
  puntos
    .map((t, i) => etiqueta(t, (W * (i + 0.5)) / puntos.length, y, 0.6 + i * 0.15).replace('">', `"><s style="background:${COLORES[i % 4]}"></s>`))
    .join("");

/** Algo que gira alrededor de otra cosa. */
function orbita(puntos: string[]) {
  const n = Math.max(1, puntos.length);
  const cx = W / 2;
  const cy = 220;
  const radios = Array.from({ length: n }, (_, i) => ({ x: 130 + i * 70, y: 52 + i * 42 }));
  const elipse = ({ x, y }: { x: number; y: number }) => `M${cx - x} ${cy} A${x} ${y} 0 1 1 ${cx + x} ${cy} A${x} ${y} 0 1 1 ${cx - x} ${cy}`;
  return (
    svg(
      radios.map((r, i) => trazo(`path d="${elipse(r)}"`, 0.1 + i * 0.2, "var(--texto3)", `o${i}`)).join("") +
        `<circle data-k="halo" class="bz-h" cx="${cx}" cy="${cy}" r="66" stroke="var(--acento)"/><circle data-k="sol" class="bz-i" cx="${cx}" cy="${cy}" r="44" fill="var(--acento)"/>`,
    ) +
    radios.map((r, i) => satelite(elipse(r), COLORES[i % 4], 26 - i * 2, 9 + i * 5, `s${i}`)).join("") +
    filaDeColor(puntos, 455)
  );
}

/** Algo que termina donde empezó. */
function ciclo(puntos: string[]) {
  const n = puntos.length || 3;
  const cx = W / 2;
  const cy = 270;
  const r = 135;
  const en = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  const vuelta = `M${cx} ${cy - r} A${r} ${r} 0 1 1 ${cx} ${cy + r} A${r} ${r} 0 1 1 ${cx} ${cy - r}`;
  return (
    svg(
      trazo(`path d="${vuelta}"`, 0.1, "var(--acento2)", "v") +
        `<g data-k="g" class="bz-g" style="transform-origin:${cx}px ${cy}px;animation-duration:24s"><circle cx="${cx}" cy="${cy}" r="92" stroke="var(--texto3)" stroke-dasharray="2 12"/></g>` +
        Array.from({ length: n }, (_, i) => {
          const c = `cx="${r1(cx + Math.cos(en(i)) * r)}" cy="${r1(cy + Math.sin(en(i)) * r)}" r="20"`;
          return `<circle data-k="f${i}" class="bz-f" ${c}/>${trazo(`circle ${c}`, 0.4 + i * 0.2, COLORES[i % 4], `t${i}`)}`;
        }).join(""),
    ) +
    satelite(vuelta, "var(--acento)", 16, 6, "s") +
    puntos
      .map((t, i) => etiqueta(t, cx + Math.cos(en(i)) * 275, cy + Math.sin(en(i)) * 208, 0.6 + i * 0.2).replace("bz-e", "bz-e bz-m"))
      .join("")
  );
}

/** Varias cosas que terminan en una. */
function convergencia(puntos: string[]) {
  const n = puntos.length || 3;
  const y = (i: number) => 270 + (i - (n - 1) / 2) * 112;
  const via = (i: number) => `M250 ${y(i)} C400 ${y(i)} 400 270 520 270`;
  return (
    svg(
      Array.from({ length: n }, (_, i) => trazo(`path d="${via(i)}"`, 0.2 + i * 0.2, COLORES[i % 4], `t${i}`)).join("") +
        `<circle data-k="halo" class="bz-h" cx="590" cy="270" r="92" stroke="var(--acento)"/><circle data-k="cf" class="bz-f" cx="590" cy="270" r="70"/>` +
        trazo('circle cx="590" cy="270" r="70"', 0.7, "var(--acento)", "ct") +
        '<circle class="bz-p" cx="590" cy="270" r="24" style="animation-delay:1s"/>',
    ) +
    Array.from({ length: n }, (_, i) => viajera(via(i), 2.2, 0.9 + i * 0.4)).join("") +
    puntos.map((t, i) => etiqueta(t, 0, y(i), 0.4 + i * 0.2).replace("bz-e", "bz-e bz-l")).join("")
  );
}

/** Una cosa adentro de otra. */
function nucleo(puntos: string[]) {
  const n = Math.max(2, puntos.length);
  const cx = puntos.length ? 220 : W / 2;
  const cy = 270;
  const radio = (i: number) => 70 + (i * 140) / (n - 1);
  const y = (i: number) => cy + (i - (puntos.length - 1) / 2) * 104;
  return (
    svg(
      Array.from({ length: n }, (_, k) => n - 1 - k)
        .map((i) => `<circle data-k="r${i}" class="bz-c" cx="${cx}" cy="${cy}" r="${r1(radio(i))}" stroke="${COLORES[i % 4]}" fill="${COLORES[i % 4]}" style="transform-origin:${cx}px ${cy}px;animation-delay:${seg(i * 0.35)}"/>`)
        .join("") +
        `<circle data-k="p" class="bz-p" cx="${cx}" cy="${cy}" r="26" style="animation-delay:.6s"/>`,
    ) + puntos.map((t, i) => etiqueta(t, 478, y(i), 0.6 + i * 0.2).replace("bz-e", "bz-e bz-l").replace('">', `"><s style="background:${COLORES[i % 4]}"></s>`)).join("")
  );
}

/** Algo que se propaga. */
function ondas(puntos: string[]) {
  const onda = (alto: number) => `M-360 230 ${Array.from({ length: 6 }, (_, i) => `Q${-270 + i * 180} ${230 + (i % 2 ? alto : -alto)} ${-180 + i * 180} 230`).join(" ")} T900 230 T1080 230`;
  return (
    `<div class="bz-x">${svg(
      [190, 130, 70]
        .map((alto, i) => `<path data-k="w${i}" class="bz-w" d="${onda(alto)}" stroke="${COLORES[i]}" style="animation-duration:${3.2 + i * 1.3}s"/>`)
        .join(""),
    )}</div>` + filaDeColor(puntos, 430)
  );
}

/** Algo que sube o se acumula. */
function crecimiento(puntos: string[]) {
  const n = puntos.length || 3;
  const x = (i: number) => (W * (i + 0.5)) / n;
  const y = (px: number) => 390 - 320 * Math.pow(px / W, 1.7);
  const pasos = Array.from({ length: 13 }, (_, i) => `${i * 60} ${r1(y(i * 60))}`);
  const curva = `M${pasos.join(" L")}`;
  return (
    svg(
      `<path data-k="area" class="bz-i" d="${curva} L${W} 410 L0 410 Z" fill="color-mix(in srgb,var(--acento2) 12%,transparent)"/>` +
        trazo(`path d="M0 410 H${W}"`, 0, "var(--texto3)", "base") +
        trazo(`path d="${curva}"`, 0.2, "var(--acento2)", "curva") +
        Array.from({ length: n }, (_, i) => {
          const c = `cx="${r1(x(i))}" cy="${r1(y(x(i)))}" r="13"`;
          return `<circle data-k="f${i}" class="bz-f" ${c}/>${trazo(`circle ${c}`, 0.5 + i * 0.2, "var(--acento)", `t${i}`)}`;
        }).join(""),
    ) +
    viajera(curva, 3.4, 1) +
    fila(puntos, 432)
  );
}

/** Una cosa conectada con otras: un lugar fijo para cada punto. */
function red(puntos: string[]) {
  const cx = W / 2;
  const cy = 235;
  const lugares = [{ x: 610, y: 110 }, { x: 110, y: 110 }, { x: 610, y: 365 }, { x: 110, y: 365 }];
  const sat = puntos.length ? lugares.slice(0, puntos.length) : lugares;
  return (
    svg(
      sat.map((p, i) => trazo(`path d="M${cx} ${cy} L${p.x} ${p.y}"`, 0.3 + i * 0.15, "var(--texto3)", `l${i}`)).join("") +
        sat
          .map((p, i) => `<circle data-k="f${i}" class="bz-f" cx="${p.x}" cy="${p.y}" r="34"/>${trazo(`circle cx="${p.x}" cy="${p.y}" r="34"`, 0.5 + i * 0.15, COLORES[i % 4], `t${i}`)}`)
          .join("") +
        `<circle data-k="halo" class="bz-h" cx="${cx}" cy="${cy}" r="98" stroke="var(--acento)"/><circle data-k="cf" class="bz-f" cx="${cx}" cy="${cy}" r="76"/>` +
        trazo(`circle cx="${cx}" cy="${cy}" r="76"`, 0.1, "var(--acento)", "ct") +
        `<circle class="bz-p" cx="${cx}" cy="${cy}" r="22" style="animation-delay:.8s"/>`,
    ) +
    sat.map((p, i) => viajera(`M${cx} ${cy} L${p.x} ${p.y}`, 2.4, 1 + i * 0.5)).join("") +
    puntos.map((t, i) => etiqueta(t, sat[i].x, sat[i].y + 48, 0.7 + i * 0.15)).join("")
  );
}

const FORMAS: Record<Dibujo, (puntos: string[]) => string> = {
  orbita,
  ciclo,
  convergencia,
  nucleo,
  ondas,
  crecimiento,
  red,
  capas,
  camino: proceso,
  engranajes: mecanismo,
  balanza: comparacion,
  momentos: (p) => (p.length > 1 ? momentos(p) : relato(p)),
  voz: relato,
};

/** Si el director no eligió: formas que no afirman de más, y dos slides seguidas nunca salen iguales. */
const POR_TIPO: Record<Slide["tipo"], Dibujo[]> = {
  // «red» (núcleo con satélites) solo si el director lo pide: por defecto se veía siempre igual.
  concepto: ["ondas", "orbita", "nucleo", "convergencia"],
  proceso: ["camino"],
  mecanismo: ["engranajes", "capas"],
  comparacion: ["balanza"],
  dato: ["crecimiento"],
  historia: ["momentos"],
  opinion: ["voz"],
};

function elegir({ tipo, dibujo, id }: Datos): Dibujo {
  const opciones = POR_TIPO[tipo];
  return dibujo ?? opciones[(Number(id?.match(/\d+/)?.[0] ?? 1) - 1) % opciones.length];
}

/** Puntos en una fila, cuando el dibujo no tiene un lugar propio para cada uno. */
const fila = (puntos: string[], y: number) =>
  puntos.map((t, i) => etiqueta(t, (W * (i + 0.5)) / puntos.length, y, 0.7 + i * 0.15)).join("");

/**
 * `v2`: etiquetas de hasta 72 caracteres y el dibujo que pide la forma de la idea (`FORMAS`).
 * Sin `v2` (/vivo?escena=1 y la home), el boceto de siempre.
 */
export function boceto(datos: Datos, v2 = false): string {
  const { tipo, puntos, dato } = datos;
  const p = puntos.map((t) => (v2 ? t.trim() : corto(t, 52))).filter(Boolean).slice(0, 4);
  if (v2 && !(tipo === "dato" && dato?.valor.trim())) {
    const forma = elegir(datos);
    return `<div class="bz" data-k="${forma}" aria-hidden="true">${FORMAS[forma](p)}</div>`;
  }
  // `forma` identifica al dibujo: si la slide crece con la misma forma, solo se mueve lo que cambia.
  const [forma, dibujo] =
    tipo === "dato" && dato?.valor.trim()
      ? ["cifra", cifra(dato, p)]
      : tipo === "proceso"
        ? ["proceso", proceso(p)]
        : tipo === "mecanismo"
          ? ["mecanismo", mecanismo(p)]
          : tipo === "comparacion"
            ? ["comparacion", comparacion(p)]
            : tipo === "historia" || tipo === "opinion"
              ? ["relato", relato(p)]
              : ["concepto", concepto(p)];
  return `<div class="bz" data-k="${forma}" aria-hidden="true">${dibujo}</div>`;
}

export const BOCETO_CSS = `
.bz{position:absolute;left:520px;top:72px;width:${W}px;height:${H}px}
.bz *{transition:cx .8s,cy .8s,r .8s,d .8s,left .8s,top .8s,transform-origin .8s;transition-timing-function:cubic-bezier(.4,0,.2,1)}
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
.bz-e s{display:block;width:10px;height:10px;margin:0 auto 8px;border-radius:50%}
.bz-l s{margin:0 0 6px}
.bz-m{transform:translate(-50%,-50%)}
.bz-i{opacity:0;animation:bzI .8s .3s forwards}
.bz-h{opacity:.2;transform-box:fill-box;transform-origin:center;animation:bzH 3s ease-out infinite}
.bz-c{fill-opacity:.07;animation:bzC 5s ease-in-out infinite}
.bz-s{position:absolute;left:0;top:0;border-radius:50%;animation:bzS linear infinite,bzI .6s .5s both}
.bz-x{position:absolute;inset:0;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent)}
.bz-w{animation:bzW linear infinite}
@keyframes bzH{0%{opacity:.5;transform:scale(.8)}100%{opacity:0;transform:scale(1.35)}}
@keyframes bzC{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
@keyframes bzS{to{offset-distance:100%}}
@keyframes bzW{to{transform:translateX(360px)}}
@keyframes bzT{to{stroke-dashoffset:0}}
@keyframes bzA{to{stroke-dashoffset:var(--hasta)}}
@keyframes bzI{from{opacity:0}to{opacity:1}}
@keyframes bzP{0%,100%{opacity:.25;transform:scale(.8)}35%{opacity:1;transform:scale(1.15)}}
@keyframes bzG{to{transform:rotate(360deg)}}
@keyframes bzB{0%,100%{transform:rotate(0)}25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
@keyframes bzO{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}
@keyframes bzV{0%{offset-distance:0%;opacity:0}12%,88%{opacity:1}100%{offset-distance:100%;opacity:0}}
@media (prefers-reduced-motion:reduce){.bz *{animation-duration:.01s!important;animation-delay:0s!important;animation-iteration-count:1!important}.bz-p,.bz-v{animation:none!important}.bz-p{opacity:1}.bz-w,.bz-s,.bz-h{animation:none!important}}
`;
