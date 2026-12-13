/**
 * Dibujo progresivo: mientras el artista todavía escribe, se corta el código en la
 * última sentencia completa y ese prefijo se ejecuta en un iframe aislado (el mismo
 * sandbox y la misma CSP que la slide final). Como las slides son imperativas
 * (título → escena → piezas → etiquetas → controles), cada prefijo dibuja un poco más.
 *
 * Es «mejor esfuerzo»: si un prefijo no corre, no se muestra y se espera al siguiente.
 * La slide final sigue pasando por la prueba de siempre.
 */

export type Prefijo = {
  /** Fragmento ejecutable (va dentro de #slide). */
  html: string;
  /** Sentencias de código incluidas; sube a medida que llega más. */
  sentencias: number;
};

const ABRE_SCRIPT = /<script\b[^>]*>/gi;

/** Cortes posibles de un script incompleto: índices donde termina una sentencia de nivel superior. */
export function cortesDeSentencia(js: string): number[] {
  const cortes: number[] = [];
  let nivel = 0;
  /** Nivel de llaves en el que se abrió cada `${` de una plantilla. */
  const plantillas: number[] = [];
  let modo: "codigo" | "'" | '"' | "`" | "//" | "/*" = "codigo";
  let ultimo = ""; // último carácter de código que no es espacio

  for (let i = 0; i < js.length; i++) {
    const c = js[i];
    const sig = js[i + 1];
    if (modo === "//") {
      if (c === "\n") {
        modo = "codigo";
        i--; // el salto de línea también cuenta como posible corte
      }
      continue;
    }
    if (modo === "/*") {
      if (c === "*" && sig === "/") {
        modo = "codigo";
        i++;
      }
      continue;
    }
    if (modo === "'" || modo === '"') {
      if (c === "\\") i++;
      else if (c === modo || c === "\n") modo = "codigo";
      continue;
    }
    if (modo === "`") {
      if (c === "\\") i++;
      else if (c === "`") modo = "codigo";
      else if (c === "$" && sig === "{") {
        plantillas.push(nivel);
        nivel++;
        modo = "codigo";
        i++;
      }
      continue;
    }
    // código
    if (c === "/" && sig === "/") modo = "//";
    else if (c === "/" && sig === "*") modo = "/*";
    else if (c === "'" || c === '"' || c === "`") {
      modo = c;
      ultimo = c;
    } else if (c === "(" || c === "[" || c === "{") {
      nivel++;
      ultimo = c;
    } else if (c === ")" || c === "]" || c === "}") {
      nivel--;
      ultimo = c;
      if (c === "}" && plantillas.length && plantillas[plantillas.length - 1] === nivel) {
        plantillas.pop();
        modo = "`";
      }
    } else if (c === ";") {
      if (nivel === 0 && !plantillas.length) cortes.push(i + 1);
      ultimo = c;
    } else if (c === "\n") {
      // Sin punto y coma: una línea de nivel superior que cierra bloque o llamada.
      if (nivel === 0 && !plantillas.length && (ultimo === "}" || ultimo === ")")) {
        if (cortes[cortes.length - 1] !== i) cortes.push(i);
        ultimo = "";
      }
    } else if (c.trim()) ultimo = c;
  }
  return cortes;
}

/**
 * Revisa la sintaxis sin ejecutar nada: arma la función y no la llama.
 * Si la página prohíbe `new Function` (CSP), se da por buena: el iframe decide.
 */
function sintaxisValida(js: string): boolean {
  const cuerpo = js.replace(/^\s*import\b[^;\n]*;?/gm, "");
  try {
    new Function(`return async function(){${cuerpo}\n}`);
    return true;
  } catch (e) {
    return !(e instanceof SyntaxError);
  }
}

/** Marcado seguro de mostrar: sin un <style> a medio escribir ni una etiqueta cortada. */
function marcadoCompleto(html: string): string {
  let t = html;
  const abre = t.toLowerCase().lastIndexOf("<style");
  if (abre >= 0 && t.toLowerCase().indexOf("</style>", abre) < 0) t = t.slice(0, abre);
  const menor = t.lastIndexOf("<");
  if (menor > t.lastIndexOf(">")) t = t.slice(0, menor);
  return t;
}

/** Devuelve la parte del código parcial que ya se puede ejecutar, o null si todavía no hay nada que dibujar. */
export function prefijoEjecutable(parcial: string): Prefijo | null {
  // Lo que el modelo escribe antes del primer tag (su plan) nunca se dibuja.
  const m = parcial.match(/<(?:style|script|div|section|svg|canvas|main|article|figure|header)\b/i);
  if (!m) return null;
  const texto = parcial.slice(m.index);
  let html = "";
  let sentencias = 0;
  let pos = 0;
  ABRE_SCRIPT.lastIndex = 0;

  while (true) {
    const m = ABRE_SCRIPT.exec(texto);
    if (!m) {
      html += marcadoCompleto(texto.slice(pos));
      break;
    }
    html += texto.slice(pos, m.index);
    const inicio = m.index + m[0].length;
    const cierre = texto.toLowerCase().indexOf("</script>", inicio);
    if (cierre >= 0) {
      // Script terminado: entra entero.
      const js = texto.slice(inicio, cierre);
      html += `${m[0]}${js}</script>`;
      sentencias += cortesDeSentencia(js).length + 1;
      pos = cierre + "</script>".length;
      ABRE_SCRIPT.lastIndex = pos;
      continue;
    }
    // Script a medio escribir: hasta la última sentencia completa que compile.
    const js = texto.slice(inicio);
    const cortes = cortesDeSentencia(js);
    for (let k = cortes.length - 1, pruebas = 0; k >= 0 && pruebas < 5; k--, pruebas++) {
      const prefijo = js.slice(0, cortes[k]);
      if (sintaxisValida(prefijo)) {
        // Solo imports todavía no dibuja nada.
        const util = prefijo.replace(/^\s*import\b[^;\n]*;?/gm, "").trim();
        if (util) {
          html += `${m[0]}${prefijo}\n</script>`;
          sentencias += k + 1;
        }
        break;
      }
    }
    break;
  }

  const visible = html.replace(/<style[\s\S]*?<\/style>/gi, "").trim();
  if (!visible) return null;
  return { html, sentencias };
}

/** Llamadas que ponen algo a la vista en la zona del dibujo (no en la columna del título). */
const DIBUJA = /\.agregar\(|\.append(?:Child)?\(|\bLG\.(?:pasos|barras|flujo|particulas|onda|lineaDeTiempo)\(/;

/** Si un prefijo ya muestra algo más que el título y las notas. */
export function dibujaAlgo(html: string): boolean {
  const js = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n");
  if (DIBUJA.test(js)) return true;
  const marcado = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
  return /<(?:svg|canvas|img)\b/i.test(marcado) || marcado.replace(/<[^>]*>/g, "").trim().length > 0;
}
