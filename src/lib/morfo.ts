/**
 * Morph en vivo de la slide base, DENTRO del iframe: el estudio manda el fragmento nuevo por
 * postMessage ({ lgBase: true, html }) y la slide se transforma sin recargar. Lo que no cambió
 * sigue animándose; las palabras nuevas entran con un fundido desenfocado; lo que sobra se va.
 * Así el texto nunca parpadea: la slide se escribe sola mientras el speaker habla.
 */
export const SCRIPT_MORFO = `(function(){
var EASE="cubic-bezier(.22,1,.36,1)";
function salir(el,ms){if(!el||el.__saliendo)return;el.__saliendo=1;el.style.transition="opacity "+(ms||420)+"ms ease, filter "+(ms||420)+"ms ease";el.style.opacity="0";el.style.filter="blur(6px)";setTimeout(function(){el.remove()},(ms||420)+40)}
function entrar(el,demora){if(!el||!el.style)return;el.style.opacity="0";el.style.filter="blur(8px)";el.style.transition="none";requestAnimationFrame(function(){requestAnimationFrame(function(){el.style.transition="opacity .7s "+EASE+" "+(demora||0)+"ms, filter .7s "+EASE+" "+(demora||0)+"ms";el.style.opacity="";el.style.filter=""})})}
function palabras(t){return (t||"").replace(/\\s+/g," ").trim().split(" ").filter(Boolean)}
function textoDe(el){return el.__texto!=null?el.__texto:el.textContent}
function morfTexto(viejo,nuevo){
  var a=palabras(textoDe(viejo)),b=palabras(nuevo.textContent);
  if(a.join(" ")===b.join(" "))return;
  var i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;
  var spans=viejo.querySelectorAll(":scope > span.lgw");
  if(!spans.length){viejo.textContent="";for(var k=0;k<i;k++){var s0=document.createElement("span");s0.className="lgw";s0.textContent=a[k]+" ";viejo.appendChild(s0)}spans=viejo.querySelectorAll(":scope > span.lgw")}
  for(var j=spans.length-1;j>=i;j--){(function(s){s.style.position="absolute";s.style.visibility="hidden";s.remove()})(spans[j])}
  for(var n=i;n<b.length;n++){var s=document.createElement("span");s.className="lgw";s.textContent=b[n]+" ";s.style.display="inline-block";s.style.whiteSpace="pre";s.style.opacity="0";s.style.filter="blur(8px)";s.style.transform="translateY(.18em)";viejo.appendChild(s);(function(s,d){requestAnimationFrame(function(){requestAnimationFrame(function(){s.style.transition="opacity .6s "+EASE+" "+d+"ms, filter .6s "+EASE+" "+d+"ms, transform .6s "+EASE+" "+d+"ms";s.style.opacity="1";s.style.filter="none";s.style.transform="none"})})})(s,(n-i)*45)}
  viejo.__texto=b.join(" ");
  if(nuevo.getAttribute("style")!==viejo.getAttribute("style")&&!viejo.querySelector("span.lgw"))viejo.setAttribute("style",nuevo.getAttribute("style")||"");
}
function clave(el,i){return (el.getAttribute&&el.getAttribute("data-k"))||(el.tagName+":"+i)}
function morfHijos(padre,nuevoPadre){
  var viejos={},orden=[];Array.prototype.forEach.call(padre.children,function(c,i){if(!c.__saliendo){viejos[clave(c,i)]=c}});
  var usados={};var prev=null;
  Array.prototype.forEach.call(nuevoPadre.children,function(nc,i){
    var k=clave(nc,i),v=viejos[k];usados[k]=1;
    if(v&&v.outerHTML===nc.outerHTML){prev=v;return}
    var imp=document.importNode(nc,true);
    if(v&&v.classList&&v.classList.contains("bz-e")&&v.textContent===nc.textContent){
      v.style.transition="left .6s "+EASE+", top .6s "+EASE;v.style.left=nc.style.left;v.style.top=nc.style.top;v.style.animation="none";v.style.opacity="1";prev=v;return}
    if(v){padre.insertBefore(imp,v);salir(v,360)}
    else{if(prev&&prev.nextSibling)padre.insertBefore(imp,prev.nextSibling);else if(!prev)padre.insertBefore(imp,padre.firstChild);else padre.appendChild(imp)}
    prev=imp;
  });
  Object.keys(viejos).forEach(function(k){if(!usados[k])salir(viejos[k],380)});
}
function morfBoceto(slide,viejo,nuevo){
  if(!nuevo){salir(viejo,500);return}
  var imp=document.importNode(nuevo,true);
  if(!viejo){slide.insertBefore(imp,slide.firstChild.nextSibling);entrar(imp,0);return}
  if(viejo.getAttribute("data-forma")!==nuevo.getAttribute("data-forma")){viejo.removeAttribute("class");viejo.className="bz";viejo.style.zIndex="0";viejo.parentNode.insertBefore(imp,viejo.nextSibling);salir(viejo,600);entrar(imp,120);return}
  var sv=viejo.querySelector(":scope > svg"),sn=nuevo.querySelector(":scope > svg");
  if(sv&&sn){if(sv.getAttribute("viewBox")!==sn.getAttribute("viewBox"))sv.setAttribute("viewBox",sn.getAttribute("viewBox"));morfHijos(sv,sn)}
  var hv=document.createElement("div"),hn=document.createElement("div");
  // Hijos HTML (etiquetas, luces viajeras): se comparan aparte del svg.
  var vh=Array.prototype.filter.call(viejo.children,function(c){return c.tagName!=="svg"&&!c.__saliendo});
  var nh=Array.prototype.filter.call(nuevo.children,function(c){return c.tagName!=="svg"});
  var mapa={};vh.forEach(function(c,i){mapa[clave(c,i)]=c});var usados={};
  nh.forEach(function(nc,i){var k=clave(nc,i),v=mapa[k];usados[k]=1;
    if(v&&v.outerHTML===nc.outerHTML)return;
    if(v&&v.classList.contains("bz-e")&&v.textContent===nc.textContent){v.style.transition="left .6s "+EASE+", top .6s "+EASE;v.style.left=nc.style.left;v.style.top=nc.style.top;v.style.animation="none";v.style.opacity="1";return}
    var imp2=document.importNode(nc,true);viejo.appendChild(imp2);if(v)salir(v,360)});
  vh.forEach(function(c,i){if(!usados[clave(c,i)])salir(c,380)});
}
function aplicar(html){
  var slide=document.getElementById("slide");if(!slide)return;
  var t=document.createElement("template");t.innerHTML=html;var f=t.content;
  var est=f.querySelector("style"),ev=slide.querySelector(":scope > style");
  if(est&&ev&&ev.textContent!==est.textContent)ev.textContent=est.textContent;else if(est&&!ev)slide.insertBefore(document.importNode(est,true),slide.firstChild);
  morfBoceto(slide,slide.querySelector(":scope > .bz:not([data-saliendo])"),f.querySelector(".bz"));
  var lv=slide.querySelector(":scope > .lgb"),ln=f.querySelector(".lgb");
  if(lv&&ln){
    if(lv.getAttribute("style")!==ln.getAttribute("style"))lv.setAttribute("style",ln.getAttribute("style")||"");
    ["lgb-k","lgb-t","lgb-x"].forEach(function(c){var a=lv.querySelector(":scope > ."+c),b=ln.querySelector(":scope > ."+c);
      if(a&&b){morfTexto(a,b)}else if(b&&!a){var im=document.importNode(b,true);lv.appendChild(im)}else if(a&&!b){salir(a,400)}});
  }
  ["lgb-l","lgb-a"].forEach(function(c){var a=slide.querySelector(":scope > ."+c),b=f.querySelector(":scope > ."+c);
    if(b&&!a){var im=document.importNode(b,true);slide.appendChild(im)}else if(a&&!b){salir(a,500)}});
}
addEventListener("message",function(e){var d=e.data;if(d&&d.lgBase&&typeof d.html==="string"){try{aplicar(d.html)}catch(err){}}});
})();`;
