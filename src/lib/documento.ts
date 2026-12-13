import type { Brief } from "./brief";
import type { Slide } from "./lienzo";

/** Tipografía de la marca embebida como data URL (el iframe aislado no puede pedir fuentes). */
let fuenteDataUrl: string | null = null;
let cargando: Promise<void> | null = null;

export function precargarFuente(): Promise<void> {
  if (fuenteDataUrl) return Promise.resolve();
  if (cargando) return cargando;
  cargando = fetch("/fonts/space-grotesk-latin.woff2")
    .then((r) => r.blob())
    .then(
      (blob) =>
        new Promise<void>((resolve) => {
          const lector = new FileReader();
          lector.onload = () => {
            fuenteDataUrl = String(lector.result);
            resolve();
          };
          lector.readAsDataURL(blob);
        }),
    )
    .catch(() => {});
  return cargando;
}

const escapar = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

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
  paleta: Brief["paleta"],
  token: string,
  previa = false,
): string {
  const origen = typeof window !== "undefined" ? window.location.origin : "";
  const fuente = fuenteDataUrl
    ? `@font-face{font-family:"Space Grotesk";src:url(${fuenteDataUrl}) format("woff2");font-weight:300 700;font-display:block}`
    : "";
  const importmap = JSON.stringify({
    imports: {
      three: `${origen}/vendor/three/three.module.js`,
      "three/addons/": `${origen}/vendor/three/addons/`,
      "lg-kit": `${origen}/kit/lg-kit.js`,
    },
  });
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' ${origen}; img-src data: blob:; font-src data:; media-src data: blob:">
<script>
window.__lgToken=${JSON.stringify(token)};window.__lgErr=null;
function __lgAvisar(t,d){try{parent.postMessage({lg:true,token:window.__lgToken,tipo:t,detalle:d},"*")}catch(e){}}
addEventListener("error",function(e){var m=e.message||(e.target&&e.target.src?"no cargó "+e.target.src:"error");if(!window.__lgErr){window.__lgErr=m;__lgAvisar("error",m)}},true);
addEventListener("unhandledrejection",function(e){var m=String(e.reason&&e.reason.message||e.reason);if(!window.__lgErr){window.__lgErr=m;__lgAvisar("error",m)}});
addEventListener("load",function(){setTimeout(function(){if(window.__lgErr)return;var s=document.getElementById("slide");if(!s||(!s.innerText.trim()&&!s.querySelector("canvas,svg,img"))){__lgAvisar("error","la slide quedó en blanco");return}__lgAvisar("listo")},${previa ? 150 : 400})});
</script>
<script type="importmap">${importmap}</script>
<style>${fuente}
:root{--fondo:${paleta.fondo};--texto:${paleta.texto};--acento:${paleta.acento};--acento2:${paleta.acento2};--fuente:"Space Grotesk",ui-sans-serif,system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1280px;height:720px;overflow:hidden;background:var(--fondo);color:var(--texto);font-family:var(--fuente);-webkit-font-smoothing:antialiased}
#slide{position:relative;width:1280px;height:720px;overflow:hidden}
</style></head><body><div id="slide">${fragmento}</div></body></html>`;
}

/**
 * Slide base (velocidad 1 de LG-27): sale en el momento con lo que devolvió el
 * director, sin esperar a otra IA. Siempre aparece.
 */
export function htmlBase(s: Slide): string {
  const puntos = s.puntos
    .map((p, i) => `<li style="animation-delay:${0.45 + i * 0.12}s">${escapar(p)}</li>`)
    .join("");
  const dato = s.dato
    ? `<div class="d"><b>${escapar(s.dato.valor)}</b><span>${escapar(s.dato.etiqueta)}</span></div>`
    : "";
  return `<style>
.b{position:absolute;inset:0;padding:84px 96px;display:grid;grid-template-columns:${s.dato ? "1.35fr 1fr" : "1fr"};gap:64px;align-content:center}
.k{font-size:20px;letter-spacing:.2em;text-transform:uppercase;color:var(--acento2);opacity:0;animation:i .5s .05s forwards}
.t{margin-top:20px;font-size:${s.titulo.length > 28 ? 64 : 80}px;line-height:1.02;font-weight:650;letter-spacing:-.025em;opacity:0;animation:i .6s .15s forwards}
.x{margin-top:26px;font-size:30px;line-height:1.32;max-width:820px;color:color-mix(in srgb,var(--texto) 78%,transparent);opacity:0;animation:i .6s .3s forwards}
ul{margin-top:34px;list-style:none;display:grid;gap:14px}
li{font-size:28px;padding-left:34px;position:relative;opacity:0;animation:i .5s forwards}
li::before{content:"";position:absolute;left:0;top:.5em;width:16px;height:3px;background:var(--acento)}
.d{align-self:center;border-left:4px solid var(--acento);padding-left:36px;opacity:0;animation:i .7s .35s forwards}
.d b{display:block;font-size:132px;line-height:.95;font-weight:700;color:var(--acento2);letter-spacing:-.03em}
.d span{display:block;margin-top:14px;font-size:26px;line-height:1.3}
@keyframes i{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
</style>
<div class="b"><div><div class="k">${escapar(s.tema)} · ${escapar(s.tipo)}</div><div class="t">${escapar(s.titulo)}</div>${s.idea ? `<div class="x">${escapar(s.idea)}</div>` : ""}${puntos ? `<ul>${puntos}</ul>` : ""}</div>${dato}</div>`;
}

/** Saca envoltorios que a veces agregan los modelos (```html ... ```, <html>, <body>). */
export function limpiarFragmento(texto: string): string {
  let t = texto.trim();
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
