import { ACTUALIZADOR } from "./actualizador";
import type { Brief } from "./brief";
import { boceto, BOCETO_CSS } from "./boceto";
import type { Slide } from "./lienzo";
import { scriptDeCaptura } from "./reel/captura-iframe";

/** Identidad Ácido (dirección E · Cristal). Reemplaza a la paleta violeta vieja. */
export const PALETA_ACIDO: Brief["paleta"] = {
  fondo: "#05060A",
  texto: "#F3F6F8",
  acento: "#D4FF3A",
  acento2: "#2EFFB0",
};

/** Si llega la paleta violeta vieja (brief guardado antes del cambio), se usa Ácido. */
function paletaEfectiva(p: Brief["paleta"]): Brief["paleta"] {
  return !p || /^#8455ff$/i.test(p.acento) ? PALETA_ACIDO : p;
}

/** Tipografías de la marca embebidas como data URL (el iframe aislado no puede pedir fuentes). */
const FUENTES = [
  { familia: "Geologica", url: "/fonts/geologica-latin-wght.woff2", pesos: "100 900" },
  { familia: "Martian Mono", url: "/fonts/martian-mono-latin-wght.woff2", pesos: "100 800" },
];
let fuentesCss: string | null = null;
let cargando: Promise<void> | null = null;
/** En las versiones de prueba, el kit de esta versión va dentro del documento (ver `origenDelKit`). */
let kitPropio: string | null = null;

const aDataUrl = (url: string) =>
  fetch(url)
    .then((r) => r.blob())
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const lector = new FileReader();
          lector.onload = () => resolve(String(lector.result));
          lector.onerror = reject;
          lector.readAsDataURL(blob);
        }),
    );

export function precargarFuente(): Promise<void> {
  if (fuentesCss) return Promise.resolve();
  if (cargando) return cargando;
  const kit =
    origenDelKit(window.location) === window.location.origin
      ? null
      : fetch("/kit/lg-kit.js")
          .then((r) => (r.ok ? r.text() : Promise.reject()))
          .then((js) => void (kitPropio = `data:text/javascript;charset=utf-8,${encodeURIComponent(js)}`))
          .catch(() => {});
  cargando = Promise.all(
    FUENTES.map((f) =>
      aDataUrl(f.url)
        .then(
          (d) =>
            `@font-face{font-family:"${f.familia}";src:url(${d}) format("woff2");font-weight:${f.pesos};font-display:block}`,
        )
        .catch(() => ""),
    ),
  )
    .then(async (css) => {
      await kit;
      fuentesCss = css.join("");
    })
    .catch(() => {});
  return cargando;
}

const escapar = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * De dónde carga cada slide el kit y three.js. Las versiones de prueba de Vercel piden iniciar
 * sesión, y el iframe aislado no lleva la sesión: ahí los archivos salen del sitio público.
 * Aporte de Mateo (3a0c391). Solo lo usa el ensayo V2 (`documentoSlide(..., { kitPublico: true })`):
 * el estudio V1 sigue cargando siempre desde su propio origen. El origen público es una constante
 * (nunca lo elige el usuario) y solo se usa en previews protegidas del equipo.
 */
export const SITIO_PUBLICO = "https://liveguide-seven.vercel.app";
const PREVIEW_PROTEGIDA = /^[a-z0-9-]+-monti3s-projects\.vercel\.app$/;
export const origenDelKit = (sitio: { origin: string; hostname: string }) =>
  PREVIEW_PROTEGIDA.test(sitio.hostname) ? SITIO_PUBLICO : sitio.origin;

/**
 * Documento completo de una slide. Corre en un iframe con sandbox «allow-scripts»
 * (origen opaco: no ve la app) y una CSP que solo deja cargar el kit y three.js
 * desde este mismo servidor: ningún otro pedido a la red.
 *
 * Avisa al padre con postMessage: «listo» si renderizó, «error» si algo falló.
 * Los errores que aparezcan después de «listo» también se avisan (el padre reintenta).
 *
 * `previa`: vista previa del dibujo progresivo (código todavía incompleto); avisa antes.
 */
export function documentoSlide(
  fragmento: string,
  paletaBrief: Brief["paleta"],
  token: string,
  previa = false,
  opciones: { kitPublico?: boolean } = {},
): string {
  const paleta = paletaEfectiva(paletaBrief);
  // El padre (para la captura de reels) es siempre esta página; el kit puede salir del sitio público (V2).
  const padre = typeof window === "undefined" ? "" : window.location.origin;
  const origen = typeof window === "undefined" ? "" : opciones.kitPublico ? origenDelKit(window.location) : padre;
  const fuente = fuentesCss ?? "";
  const importmap = JSON.stringify({
    imports: {
      three: `${origen}/vendor/three/three.module.js`,
      "three/addons/": `${origen}/vendor/three/addons/`,
      "lg-kit": kitPropio ?? `${origen}/kit/lg-kit.js`,
    },
  });
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' ${origen}${kitPropio ? " data:" : ""}; img-src data: blob:; font-src data:; media-src data: blob:">
<script>
window.__lgToken=${JSON.stringify(token)};window.__lgErr=null;
function __lgAvisar(t,d){try{parent.postMessage({lg:true,token:window.__lgToken,tipo:t,detalle:d},"*")}catch(e){}}
function __lgDePieza(t,m){var p=/lg-pieza-([\\w-]+)\\.js/.exec(t||"");if(p)__lgAvisar("pieza-error",p[1]+"|"+m);return p}
addEventListener("error",function(e){if(__lgDePieza((e.filename||"")+(e.error&&e.error.stack||""),e.message))return;var m=e.message||(e.target&&e.target.src?"no cargó "+e.target.src:"error");if(!window.__lgErr){window.__lgErr=m;__lgAvisar("error",m)}},true);
addEventListener("unhandledrejection",function(e){var m=String(e.reason&&e.reason.message||e.reason);if(__lgDePieza(e.reason&&e.reason.stack,m))return;if(!window.__lgErr){window.__lgErr=m;__lgAvisar("error",m)}});
addEventListener("load",function(){setTimeout(function(){if(window.__lgErr)return;var s=document.getElementById("slide");if(!s||(!s.innerText.trim()&&!s.querySelector("canvas,svg,img"))){__lgAvisar("error","la slide quedó en blanco");return}__lgAvisar("listo")},${previa ? 150 : 400})});
${ACTUALIZADOR}
</script>
<script>${previa ? "" : scriptDeCaptura(padre)}</script>
<script type="importmap">${importmap}</script>
<style>${fuente}
:root{--fondo:${paleta.fondo};--texto:${paleta.texto};--acento:${paleta.acento};--acento2:${paleta.acento2};--cian:#00B2FF;--hondo:#062A4F;--coral:#FF4D6D;--texto2:color-mix(in srgb,var(--texto) 66%,var(--fondo));--texto3:color-mix(in srgb,var(--texto) 42%,var(--fondo));--linea:color-mix(in srgb,var(--texto) 12%,transparent);--fuente:"Geologica",ui-sans-serif,system-ui,sans-serif;--mono:"Martian Mono",ui-monospace,monospace}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1280px;height:720px;overflow:hidden;background:var(--fondo);color:var(--texto);font-family:var(--fuente);font-weight:300;-webkit-font-smoothing:antialiased}
#slide{position:relative;width:1280px;height:720px;overflow:hidden}
</style></head><body><div id="slide">${fragmento}</div></body></html>`;
}

/** Recorta a una cantidad de caracteres sin cortar palabras. */
function abreviar(texto: string | undefined, max: number): string {
  const s = (texto ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const c = s.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return (i > max * 0.6 ? c.slice(0, i) : c).replace(/[\s,.;:–-]+$/, "") + "…";
}

const NOMBRE_TIPO: Record<string, string> = { comparacion: "comparación", opinion: "opinión" };

/**
 * Slide base: placeholder de 1–2 s mientras la IA escribe la slide rica.
 * Título grande + anillo punteado (= «generado por IA») que gira y un
 * «generando…» en mono. Sin texto de relleno: la que cuenta es la rica.
 *
 * Si la slide trae sus puntos (estudio y público), el título va a la columna izquierda,
 * donde lo pone el kit, y a la derecha se arma un boceto según el tipo de idea.
 */
export function htmlBase(s: Slide, v2 = false): string {
  const titulo = abreviar(s.titulo, 90) || "Idea";
  // V2 (Mateo, 3a0c391): idea más larga y título que se achica un escalón más.
  const idea = abreviar(s.idea, v2 ? 190 : 150);
  const kicker = [s.tema, NOMBRE_TIPO[s.tipo] ?? s.tipo].filter(Boolean).map((x) => escapar(abreviar(x, 40))).join(" · ");
  const conBoceto = Array.isArray(s.puntos);
  // No se promete «generando» si no hay ninguna slide interactiva en camino.
  const generando = !s.rica || s.rica.estado === "generando" || s.rica.estado === "probando";
  const tam = conBoceto
    ? v2 && titulo.length > 44
      ? 36
      : titulo.length > 34
        ? 44
        : 54
    : titulo.length > 60
      ? 64
      : titulo.length > 32
        ? 80
        : 104;
  const inv = s.investigacion;
  const bloqueInv = inv?.nota
    ? `<div class="lgb-inv"><div class="lgb-inv-h"><span>VERIFICADO</span><i>· ${escapar(abreviar(inv.fuente, 32))}</i></div>${
        inv.dato?.valor ? `<div class="lgb-inv-d"><b>${escapar(abreviar(inv.dato.valor, 22))}</b><span>${escapar(abreviar(inv.dato.etiqueta, 48))}</span></div>` : ""
      }<p>${escapar(abreviar(inv.nota, 130))}</p></div>`
    : "";
  return `<style>
.lgb{position:absolute;inset:0;padding:0 96px;display:flex;flex-direction:column;justify-content:center}
.lgb-k{font:400 14px/1.6 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--texto3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:860px;opacity:0;animation:lgbIn .6s .05s forwards}
.lgb-t{margin-top:28px;max-width:900px;max-height:${Math.round(tam * 1.04 * 3)}px;overflow:hidden;font-size:${tam}px;line-height:1.04;font-weight:200;letter-spacing:-.035em;opacity:0;animation:lgbIn .8s .12s cubic-bezier(.2,.8,.2,1) forwards}
.lgb-x{margin-top:28px;max-width:760px;font-size:26px;line-height:1.35;color:var(--texto2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;opacity:0;animation:lgbIn .8s .3s forwards}
.lgb-inv{margin-top:28px;max-width:440px;padding:14px 18px;border:1px solid var(--linea);border-left:2px solid var(--acento2);border-radius:12px;background:color-mix(in srgb,var(--fondo) 88%,var(--texto) 5%);opacity:0;animation:lgbIn .65s .25s forwards}
.lgb-inv-h{display:flex;align-items:center;gap:6px;font:400 11px/1.2 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--acento2)}
.lgb-inv-h i{font-style:normal;color:var(--texto3);text-transform:none;letter-spacing:.04em}
.lgb-inv-d{margin-top:8px;display:flex;align-items:baseline;gap:10px}
.lgb-inv-d b{font-size:28px;font-weight:400;letter-spacing:-.02em;color:var(--acento)}
.lgb-inv-d span{font-size:15px;color:var(--texto2)}
.lgb-inv p{margin-top:8px;font-size:17px;line-height:1.35;color:var(--texto)}
.lgb-a{position:absolute;right:96px;bottom:72px;display:flex;align-items:center;gap:16px;font:400 13px/1 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--texto2);opacity:0;animation:lgbIn .6s .5s forwards}
.lgb-a svg{width:44px;height:44px;animation:lgbGira 6s linear infinite}
.lgb-a .p{animation:lgbLate 1.4s ease-in-out infinite}
.lgb-l{position:absolute;left:96px;right:96px;bottom:72px;height:1px;background:var(--linea);overflow:hidden;max-width:calc(100% - 192px - 260px)}
.lgb-l::after{content:"";position:absolute;top:0;bottom:0;width:30%;background:var(--acento);animation:lgbBarre 1.6s cubic-bezier(.6,0,.4,1) infinite}
@keyframes lgbIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes lgbGira{to{transform:rotate(360deg)}}
@keyframes lgbLate{50%{opacity:.35}}
@keyframes lgbBarre{from{left:-30%}to{left:100%}}
${conBoceto ? `.lgb{right:auto;width:502px;padding:64px 0 0 72px;justify-content:flex-start}.lgb-t{margin-top:22px;padding-bottom:.14em}.lgb-x{margin-top:14px;font-size:23px;-webkit-line-clamp:${v2 ? 7 : 4}}${BOCETO_CSS}` : ""}</style>
${conBoceto ? boceto(s, v2) : ""}<div class="lgb"><div class="lgb-k">${kicker}</div><div class="lgb-t">${escapar(titulo)}</div>${idea ? `<div class="lgb-x">${escapar(idea)}</div>` : ""}${bloqueInv}</div>
${generando ? ANILLO : ""}`;
}

const ANILLO = `<div class="lgb-l"></div>
<div class="lgb-a"><span class="p">generando</span><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" fill="none" stroke="var(--acento)" stroke-width="1.5" stroke-dasharray="2.5 4" stroke-linecap="round"/><circle cx="22" cy="22" r="3.5" fill="var(--acento)"/></svg></div>`;

/**
 * Saca el texto suelto que a veces escribe el modelo ANTES del código (su plan: «need to build…»).
 * La slide empieza en el primer tag de verdad; nada de prosa del modelo llega a la pantalla.
 */
export function quitarPreambulo(texto: string): string {
  const m = texto.match(/<(?:style|script|div|section|svg|canvas|main|article|figure|header|!--|!doctype|html|head|body)\b/i);
  return m && m.index ? texto.slice(m.index) : m ? texto : "";
}

/** Saca envoltorios que a veces agregan los modelos (```html ... ```, <html>, <body>). */
export function limpiarFragmento(texto: string): string {
  let t = texto.trim();
  // Si viene en un bloque ```html, solo vale lo de adentro.
  const bloque = t.match(/```[a-zA-Z]*\s*\n([\s\S]*?)(?:```|$)/);
  if (bloque && /</.test(bloque[1])) t = bloque[1];
  t = quitarPreambulo(t);
  // Prosa después del último tag (explicaciones finales): afuera.
  const ultimo = t.lastIndexOf(">");
  if (ultimo >= 0 && /[a-zA-Z]{3,}/.test(t.slice(ultimo + 1))) t = t.slice(0, ultimo + 1);
  t = t.replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "");
  const cuerpo = t.match(/<body[^>]*>([\s\S]*?)(<\/body>|$)/i);
  if (cuerpo) {
    const estilosHead = [...t.matchAll(/<style[\s\S]*?<\/style>/gi)]
      .map((m) => m[0])
      .filter((s) => !cuerpo[1].includes(s));
    t = estilosHead.join("\n") + cuerpo[1];
  }
  return t.replace(/<!doctype[^>]*>/gi, "").replace(/<\/?(html|head|body)[^>]*>/gi, "").trim();
}
