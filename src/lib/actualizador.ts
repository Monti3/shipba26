/**
 * Corre dentro del iframe de la slide. Recibe cambios del padre sin recargar el documento:
 * - `lgBase`: el HTML nuevo de la slide base. Lo que ya estaba se queda (y se desliza a su
 *   lugar nuevo con las transiciones CSS); solo entra animado lo que se agregó.
 *   Con `lgToken`, avisa «listo» de esa versión (el laboratorio mide así cuánto tarda en verse).
 * - `lgSuma`: frases que la charla sumó después de pedir la slide interactiva.
 * - `lgPiezas`: lo mismo, dibujado: cada pieza se agrega una sola vez a la escena 3D viva.
 * Va como texto porque el iframe está aislado y no puede importar nada de la app.
 */
export const ACTUALIZADOR = `
(function(){
var clave=function(n,cuenta){if(n.nodeType!==1)return"#"+n.nodeType;if(n.dataset.k)return"k:"+n.dataset.k;var c=n.tagName+"."+(n.getAttribute("class")||"");cuenta[c]=(cuenta[c]||0)+1;return c+":"+cuenta[c]};
var sacar=function(n){if(n.nodeType!==1){n.remove();return}n.__ido=true;n.animate([{opacity:getComputedStyle(n).opacity},{opacity:0}],{duration:450,fill:"forwards"}).onfinish=function(){n.remove()}};
var igualar=function(v,n){
if(v.nodeType!==1){if(v.data!==n.data)v.data=n.data;return}
for(var i=0;i<n.attributes.length;i++){var a=n.attributes[i];if(a.name!=="style"&&v.getAttribute(a.name)!==a.value)v.setAttribute(a.name,a.value)}
if(n.style)for(var j=0;j<n.style.length;j++){var p=n.style[j];if(p.indexOf("animation")!==0&&v.style.getPropertyValue(p)!==n.style.getPropertyValue(p))v.style.setProperty(p,n.style.getPropertyValue(p))}
hijos(v,n)};
var hijos=function(v,n){
var viejos={},c={};[].slice.call(v.childNodes).forEach(function(h){if(!h.__ido)viejos[clave(h,c)]=h});
var d={},previo=null;[].slice.call(n.childNodes).forEach(function(h){
var k=clave(h,d),x=viejos[k];if(x){delete viejos[k];igualar(x,h)}else{x=document.importNode(h,true);v.insertBefore(x,previo?previo.nextSibling:v.firstChild)}previo=x});
Object.keys(viejos).forEach(function(k){sacar(viejos[k])})};
var sumar=function(textos){
var b=document.querySelector(".lg-titulo");if(!b)return;
textos.forEach(function(t){
var ya=[].slice.call(b.querySelectorAll("[data-suma]"));if(ya.some(function(p){return p.textContent===t}))return;
var p=document.createElement("p");p.dataset.suma="1";p.textContent=t;
p.style.cssText="margin-top:16px;padding-left:14px;border-left:1px solid var(--acento);font-size:20px;line-height:1.3;color:var(--texto2)";
b.appendChild(p);
var piso=document.querySelector(".lg-controles"),tope=piso?piso.getBoundingClientRect().top-16:660;
if(ya.length&&b.getBoundingClientRect().bottom>tope)ya[0].remove();
if(b.getBoundingClientRect().bottom>tope)p.remove()})};
var puestas={};
var crecer=function(p){if(puestas[p.id])return;puestas[p.id]=1;var s=document.createElement("script");s.type="module";
s.textContent='import{crecer}from"lg-kit";crecer('+JSON.stringify(p.id)+',async function(LG,esc,THREE,caja){\\n'+p.codigo+'\\n});\\n//# sourceURL=lg-pieza-'+p.id+'.js';
document.body.appendChild(s)};
addEventListener("message",function(e){if(e.source!==parent||!e.data)return;
if(typeof e.data.lgBase==="string"){var t=document.createElement("template");t.innerHTML=e.data.lgBase;hijos(document.getElementById("slide"),t.content);
var k=e.data.lgToken;if(k&&k!==window.__lgToken){window.__lgToken=k;requestAnimationFrame(function(){requestAnimationFrame(function(){__lgAvisar("listo")})})}}
if(Array.isArray(e.data.lgSuma))sumar(e.data.lgSuma);
if(Array.isArray(e.data.lgPiezas))e.data.lgPiezas.forEach(crecer)});
})();`;
