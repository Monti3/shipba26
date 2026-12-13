"use client";

import { useEffect, useRef } from "react";
import { auraCss, hexToRgb, palettes, type PaletteKey } from "./palettes";

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

// Degradado de puntos libres: ruido con deformación de dominio que mezcla
// las tres luces y deja zonas hondas para que haya profundidad, más grano fino.
const FRAG = `precision highp float;
uniform vec2 r;uniform float t;uniform float seed;uniform float depth;uniform float k;
uniform vec3 c0;uniform vec3 c1;uniform vec3 c2;uniform vec3 c3;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r;vec2 p=uv*vec2(r.x/r.y,1.)*1.15+seed;
  float s=t*.045;
  vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));
  vec2 w=vec2(fbm(p+2.2*q+vec2(1.7,9.2)+s*.8),fbm(p+2.2*q+vec2(8.3,2.8)-s*.6));
  float f=fbm(p+2.4*w);
  vec3 col=mix(c0,c1,smoothstep(.25,.75,w.x));
  col=mix(col,c2,smoothstep(.3,.85,w.y));
  col=mix(col,c3,smoothstep(.45,.95,f)*.85);
  float lit=smoothstep(mix(.18,.5,k),mix(.72,.9,k),f*.6+w.x*.55);
  col=mix(vec3(.02,.024,.04),col,mix(1.,lit,depth));
  col+=(h(gl_FragCoord.xy+fract(t))-.5)*.035;
  gl_FragColor=vec4(col,1.);
}`;

type Props = {
  palette?: PaletteKey;
  /** Desplaza el campo para que cada charla tenga una forma distinta. */
  seed?: number;
  /** 0 = color pleno; 1 = mucha zona honda. */
  depth?: number;
  /** 0 = como siempre; hacia 1 las luces quedan como islas sobre negro (fondo de interfaz). */
  contraste?: number;
  /** Dibuja un solo cuadro y libera la GPU (miniaturas). */
  still?: boolean;
  speed?: number;
  className?: string;
};

export function Aura({ palette = "acido", seed = 0, depth = 0.55, contraste = 0, still = false, speed = 1, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: still });
    if (!gl) return; // queda el respaldo CSS del contenedor

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(prog, name);
    palettes[palette].colors.forEach((hex, i) => gl.uniform3fv(u(`c${i}`), hexToRgb(hex)));
    gl.uniform1f(u("seed"), seed);
    gl.uniform1f(u("depth"), depth);
    gl.uniform1f(u("k"), contraste);

    // Se dibuja a media resolución: el campo es suave y así rinde en celulares.
    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u("r"), canvas.width, canvas.height);
    };
    resize();
    canvas.dataset.ready = "1";

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (ms: number) => {
      gl.uniform1f(u("t"), (ms / 1000) * speed + seed * 10);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    if (still || reduce) {
      draw(0);
      if (still) {
        // Se congela como imagen y se libera el contexto: hay un límite de contextos por página.
        const parent = canvas.parentElement;
        if (parent) parent.style.backgroundImage = `url(${canvas.toDataURL("image/png")})`;
        if (parent) parent.style.backgroundSize = "cover";
        canvas.style.visibility = "hidden";
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      return;
    }

    let raf = 0;
    let visible = true;
    const loop = (ms: number) => {
      if (visible) draw(ms);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      // No se pierde el contexto acá: en desarrollo React monta el efecto dos veces sobre el
      // mismo canvas y lo dejaría muerto (aura gris). Al desmontar, el navegador lo libera solo.
    };
  }, [palette, seed, depth, contraste, still, speed]);

  return (
    <div aria-hidden className={className} style={{ background: auraCss(palette), overflow: "hidden" }}>
      <canvas ref={ref} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
