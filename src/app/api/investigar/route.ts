import { z } from "zod";
import { BriefSchema } from "@/lib/brief";
import { TIPOS } from "@/lib/lienzo";

const EntradaSchema = z.object({
  brief: BriefSchema.optional(),
  tema: z.string().max(120),
  tipo: z.enum(TIPOS),
  titulo: z.string().min(1).max(200),
  idea: z.string().max(400).default(""),
  transcripcion: z.string().max(2000).default(""),
});

export type RespuestaInvestigacion = {
  enriquecer: boolean;
  nota?: string;
  dato?: { valor: string; etiqueta: string } | null;
  fuente?: string;
  url?: string;
  cache?: boolean;
  ms: number;
};

type CacheEntry = {
  expiraEn: number;
  valor: Omit<RespuestaInvestigacion, "ms" | "cache">;
};

const CACHE_TTL_MS = 10 * 60_000;
const cache = new Map<string, CacheEntry>();

function claveCache(tema: string, titulo: string): string {
  return `${tema.trim().toLowerCase()}::${titulo.trim().toLowerCase()}`;
}

function dominioDe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function extraerTextoYCitas(respuesta: Record<string, unknown>): {
  texto: string;
  citas: Array<{ url: string; titulo: string }>;
} {
  let texto = typeof respuesta.output_text === "string" ? respuesta.output_text : "";
  const citas: Array<{ url: string; titulo: string }> = [];
  const vistas = new Set<string>();

  if (Array.isArray(respuesta.output)) {
    for (const item of respuesta.output as Array<Record<string, unknown>>) {
      // Capturar también fuentes devueltas en web_search_call.action.sources si no hubo cita inline en el JSON
      if (item.type === "web_search_call") {
        const action = item.action as Record<string, unknown> | undefined;
        if (Array.isArray(action?.sources)) {
          for (const src of action.sources as Array<Record<string, unknown>>) {
            if (typeof src.url === "string" && !vistas.has(src.url)) {
              vistas.add(src.url);
              citas.push({
                url: src.url,
                titulo: typeof src.title === "string" ? src.title : dominioDe(src.url),
              });
            }
          }
        }
      }
      if (!Array.isArray(item.content)) continue;
      for (const bloque of item.content as Array<Record<string, unknown>>) {
        if (!texto && typeof bloque.text === "string") texto = bloque.text;
        if (Array.isArray(bloque.annotations)) {
          for (const ann of bloque.annotations as Array<Record<string, unknown>>) {
            if (ann.type === "url_citation" && typeof ann.url === "string" && !vistas.has(ann.url)) {
              vistas.add(ann.url);
              citas.push({
                url: ann.url,
                titulo: typeof ann.title === "string" ? ann.title : dominioDe(ann.url),
              });
            }
          }
        }
      }
    }
  }
  return { texto: texto.trim(), citas };
}

/**
 * Investigador grounded asíncrono (Velocidad 1.5):
 * Busca contexto verificable en la web con OpenAI Responses API + web_search_preview
 * (search_context_size: "low" para baja latencia) y SOLO aprueba resultados con cita real.
 */
export async function POST(req: Request) {
  const parsed = EntradaSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const { brief, tema, tipo, titulo, idea, transcripcion } = parsed.data;
  const t0 = Date.now();

  // Nunca investigar anécdotas personales ni opiniones
  if (tipo === "historia" || tipo === "opinion") {
    return Response.json({ enriquecer: false, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
  }

  const key = claveCache(tema, titulo);
  const hit = cache.get(key);
  if (hit && hit.expiraEn > Date.now()) {
    return Response.json({ ...hit.valor, cache: true, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return Response.json({ enriquecer: false, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
  }

  const modelo = (process.env.OPENAI_MODEL_INVESTIGADOR || "gpt-4.1-mini").trim();
  const prompt = [
    `Sos un investigador de apoyo en vivo para diapositivas de una charla en español.`,
    `Usá la herramienta de búsqueda web para verificar y aportar UN único dato o contexto técnico/histórico concreto que enriquezca esta diapositiva SIN inventar nada.`,
    brief?.contexto ? `Contexto previo de la charla: ${brief.contexto.slice(0, 600)}` : null,
    brief?.glosario?.length ? `Glosario: ${brief.glosario.join(", ")}` : null,
    `Slide actual -> Tema: "${tema}" | Tipo: ${tipo} | Título: "${titulo}"`,
    idea ? `Idea: "${idea}"` : null,
    transcripcion ? `Fragmento reciente: «${transcripcion.slice(-500)}»` : null,
    `Reglas ESTRICTAS anti-alucinación:`,
    `1. SOLO devolvé enriquecer=true si encontraste un hecho concreto y verificable en la búsqueda web que aporte valor real al público (una definición técnica precisa, una fecha/hito real o una cifra oficial).`,
    `2. NUNCA inventes cifras, fechas ni fuentes de memoria. Si no encontraste nada sólido o relevante, devolvé {"enriquecer": false}.`,
    `3. "nota": máximo 16 palabras en español claro.`,
    `4. "dato": opcional ({valor, etiqueta}) solo si hay una cifra/año verificado; si no, null.`,
    `Respondé SOLO JSON válido: {"enriquecer": true/false, "nota": "...", "dato": {"valor":"...","etiqueta":"..."} | null}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelo,
        input: prompt,
        tools: [{ type: "web_search_preview", search_context_size: "low" }],
        tool_choice: { type: "web_search_preview" },
        include: ["web_search_call.action.sources"],
        max_output_tokens: 240,
        temperature: 0.1,
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return Response.json({ enriquecer: false, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
    }

    const crudo = (await res.json()) as Record<string, unknown>;
    const { texto, citas } = extraerTextoYCitas(crudo);

    // Regla dura anti-alucinación: sin cita web real devuelta por el buscador, no se publica nada.
    if (!texto || citas.length === 0) {
      const vacio = { enriquecer: false };
      cache.set(key, { expiraEn: Date.now() + CACHE_TTL_MS, valor: vacio });
      return Response.json({ ...vacio, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
    }

    const limpio = texto.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const inicioJson = limpio.indexOf("{");
    const finJson = limpio.lastIndexOf("}");
    if (inicioJson === -1 || finJson === -1) {
      return Response.json({ enriquecer: false, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
    }
    const obj = JSON.parse(limpio.slice(inicioJson, finJson + 1)) as {
      enriquecer?: boolean;
      nota?: string;
      dato?: { valor?: string; etiqueta?: string } | null;
    };

    if (!obj.enriquecer || !obj.nota?.trim()) {
      const vacio = { enriquecer: false };
      cache.set(key, { expiraEn: Date.now() + CACHE_TTL_MS, valor: vacio });
      return Response.json({ ...vacio, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
    }

    const citaPrincipal = citas[0];
    const fuente = dominioDe(citaPrincipal.url) || citaPrincipal.titulo.slice(0, 32);
    const datoValido =
      obj.dato?.valor?.trim() && obj.dato?.etiqueta?.trim()
        ? { valor: obj.dato.valor.trim().slice(0, 28), etiqueta: obj.dato.etiqueta.trim().slice(0, 64) }
        : null;

    const resultado: Omit<RespuestaInvestigacion, "ms" | "cache"> = {
      enriquecer: true,
      nota: obj.nota.trim().slice(0, 140),
      dato: datoValido,
      fuente,
      url: citaPrincipal.url,
    };
    cache.set(key, { expiraEn: Date.now() + CACHE_TTL_MS, valor: resultado });
    return Response.json({ ...resultado, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
  } catch {
    return Response.json({ enriquecer: false, ms: Date.now() - t0 } satisfies RespuestaInvestigacion);
  }
}

export const maxDuration = 15;
