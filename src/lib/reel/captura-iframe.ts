/**
 * Script que va dentro de cada slide (iframe aislado) para el reel «educativo».
 *
 * El padre no puede dibujar un iframe en un canvas, así que la slide se fotografía sola y
 * manda los cuadros por postMessage como ImageBitmap transferible (sin copiar píxeles).
 * Solo trabaja mientras el padre lo pide: cada pedido vale 2,5 s y hay que renovarlo, así que
 * si se deja de grabar (o el padre desaparece) la captura se apaga sola.
 *
 * Cada cuadro tiene dos capas:
 * - Los <canvas> de la slide (three.js, 2D). Se copian justo después de cada cuadro de
 *   animación de la slide: ahí el buffer de WebGL todavía es válido, sin `preserveDrawingBuffer`.
 * - El DOM (título, etiquetas, controles, bocetos SVG), rasterizado con SVG + foreignObject.
 *   Las animaciones CSS se congelan en su estado de ese instante. Va más lento que los canvas.
 *   Si el navegador marca el resultado como «de otro origen» (Safari), se apaga esta capa y se
 *   avisa (`sinDom`): el reel dibuja el título por su cuenta.
 *
 * Seguridad: solo obedece mensajes cuyo `source` es el padre y cuyo origen es el de la app.
 * Es JavaScript plano (ES5) dentro de un string: corre en el documento de la slide, no acá.
 */
export function scriptDeCaptura(origenPadre: string): string {
  return `(function(){
var ORIGEN=${JSON.stringify(origenPadre)},W=960,H=540,CADA=85,CADA_DOM=320,cada=CADA,cadaDom=CADA_DOM;
var partes=String(window.__lgToken||"").split(":"),hasta=0,ultimo=0,ultimoRaf=0,ocupado=false,reloj=null;
var lienzo=null,ctx=null,capa=null,capaLista=false,domEn=0,domMal=false,pintando=false,y0=0,y1=1,fondo="";
var PROPS=["opacity","transform","stroke-dashoffset","stroke-dasharray","clip-path","visibility"];
addEventListener("message",function(e){
  if(e.source!==parent||e.origin!==ORIGEN)return;
  var d=e.data;if(!d||d.lg!==true||d.tipo!=="captura")return;
  if(d.id!==partes[0]||d.clase!==partes[1]){hasta=0;return}
  hasta=performance.now()+2500;
  if(!reloj)reloj=setInterval(function(){
    if(performance.now()>hasta){clearInterval(reloj);reloj=null;return}
    if(performance.now()-ultimoRaf>400)capturar();
  },CADA);
});
var raf=window.requestAnimationFrame;
if(raf)window.requestAnimationFrame=function(cb){return raf.call(window,function(t){cb(t);if(hasta){ultimoRaf=performance.now();capturar()}})};
function capturar(){
  var ahora=performance.now();
  if(ahora>hasta||ocupado||ahora-ultimo<cada-12)return;
  var raiz=document.getElementById("slide");if(!raiz)return;
  ultimo=ahora;
  if(!lienzo){lienzo=document.createElement("canvas");lienzo.width=W;lienzo.height=H;ctx=lienzo.getContext("2d")}
  ctx.setTransform(1,0,0,1,0,0);
  fondo=getComputedStyle(document.body).backgroundColor||"";
  ctx.fillStyle=fondo||"#05060A";
  ctx.fillRect(0,0,W,H);
  ctx.setTransform(W/1280,0,0,H/720,0,0);
  var cs=raiz.querySelectorAll("canvas");
  for(var i=0;i<cs.length;i++){var c=cs[i],r=c.getBoundingClientRect();if(r.width<2||r.height<2||!c.width)continue;try{ctx.globalAlpha=parseFloat(getComputedStyle(c).opacity)||1;ctx.drawImage(c,r.left,r.top,r.width,r.height)}catch(x){}}
  ctx.globalAlpha=1;ctx.setTransform(1,0,0,1,0,0);
  if(capaLista)try{ctx.drawImage(capa,0,0)}catch(x){}
  // La captura nunca se lleva más de ~1/8 del tiempo: si este equipo tarda, baja el ritmo sola.
  cada=Math.min(1000,Math.max(CADA,(performance.now()-ahora)*8));
  // Los primeros segundos todo entra animado: la capa de texto se refresca al ritmo rápido.
  if(!domMal&&!pintando&&ahora-domEn>(ahora<3500?CADA_DOM:cadaDom)){domEn=ahora;try{pintarDom(raiz)}catch(x){domMal=true}}
  if(!capaLista&&!domMal)return;
  ocupado=true;
  createImageBitmap(lienzo).then(function(b){
    ocupado=false;
    try{parent.postMessage({lg:true,token:window.__lgToken,tipo:"cuadro",cuadro:b,ritmo:[Math.round(cada),Math.round(cadaDom)],sinDom:domMal,desde:y0,hasta:y1,fondo:fondo},"*",[b])}
    catch(x){try{b.close()}catch(y){}domMal=true;capaLista=false;lienzo=null}
  },function(){ocupado=false;domMal=true;capaLista=false;lienzo=null});
}
function pintarDom(raiz){
  var copia=raiz.cloneNode(true),a=raiz.querySelectorAll("*"),b=copia.querySelectorAll("*");
  var arriba=720,abajo=0;
  for(var i=0;i<a.length&&i<b.length;i++){
    var el=a[i],cp=b[i],t=el.tagName;
    if(t==="SCRIPT"||t==="script"){cp.textContent="";continue}
    if(t==="STYLE"||t==="style"||!cp.style)continue;
    var st=getComputedStyle(el);
    // Dónde hay contenido de verdad (hojas visibles): el reel centra eso en su mitad.
    if(!el.firstElementChild&&st.visibility!=="hidden"&&st.display!=="none"&&parseFloat(st.opacity)>0.5){
      var q=el.getBoundingClientRect();
      if(q.width>1&&q.height>1&&q.bottom>0&&q.top<720){arriba=Math.min(arriba,Math.max(0,q.top));abajo=Math.max(abajo,Math.min(720,q.bottom))}
    }
    if(t==="CANVAS"){cp.style.visibility="hidden";continue}
    for(var j=0;j<PROPS.length;j++){var v=st.getPropertyValue(PROPS[j]);if(v)cp.style.setProperty(PROPS[j],v)}
    cp.style.setProperty("animation","none");cp.style.setProperty("transition","none");
    if(t==="INPUT"&&el.value!=null)cp.setAttribute("value",el.value);
  }
  // Recién cargada, la slide todavía no muestra nada (todo entra animado): no se manda un cuadro vacío.
  if(abajo<=arriba&&!capaLista){domEn=performance.now()-cadaDom+90;return}
  if(abajo>arriba){y0=arriba/720;y1=abajo/720}
  var css="",ss=document.querySelectorAll("style");
  for(var k=0;k<ss.length;k++)if(!raiz.contains(ss[k]))css+=ss[k].textContent+"\\n";
  var caja=document.createElement("div"),estilo=document.createElement("style"),cuerpo=getComputedStyle(document.body);
  estilo.textContent=css;
  caja.setAttribute("xmlns","http://www.w3.org/1999/xhtml");
  caja.setAttribute("style","width:1280px;height:720px;overflow:hidden;position:relative;color:"+cuerpo.color+";font-family:"+cuerpo.fontFamily.replace(/"/g,"'")+";font-weight:"+cuerpo.fontWeight+";-webkit-font-smoothing:antialiased");
  caja.appendChild(estilo);caja.appendChild(copia);
  var raizCss=getComputedStyle(document.documentElement),vars="";
  ["--fondo","--texto","--acento","--acento2"].forEach(function(n){var v=raizCss.getPropertyValue(n);if(v)vars+=n+":"+v.trim()+";"});
  var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 1280 720" style="'+vars+'"><foreignObject x="0" y="0" width="1280" height="720">'+new XMLSerializer().serializeToString(caja)+"</foreignObject></svg>";
  var img=new Image(),costo=performance.now()-domEn;pintando=true;
  img.onload=function(){
    pintando=false;var t1=performance.now();
    if(!capa){capa=document.createElement("canvas");capa.width=W;capa.height=H}
    var c2=capa.getContext("2d");c2.clearRect(0,0,W,H);
    try{c2.drawImage(img,0,0,W,H);capaLista=true}catch(x){domMal=true}
    // Solo cuenta el trabajo propio (armar y pintar), no la espera de la decodificación.
    cadaDom=Math.min(4000,Math.max(CADA_DOM,(costo+performance.now()-t1)*8));
  };
  img.onerror=function(){pintando=false;domMal=true};
  img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
})();`;
}
