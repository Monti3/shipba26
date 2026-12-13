import { afterEach, expect, test, vi } from "vitest";
import { BRIEF_POR_DEFECTO } from "@/lib/brief";
import { inicioVisual } from "@/core/dominio/visual";
import { ESQUEMA_LECTURA, ESQUEMA_VISUAL, SISTEMA_VISUAL } from "@/lib/prompts";
import { POST } from "@/app/api/decidir/route";
import { chatJson } from "@/lib/openai";
import { claudeJson } from "@/lib/claude";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/openai", () => ({ chatJson: vi.fn(), MODELO_DECISOR: "test", ErrorConfig: class extends Error {} }));
vi.mock("@/lib/claude", () => ({ claudeJson: vi.fn(), hayClaude: () => true }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const texto = "Abrimos la compuerta.";
const resultado = {
  tema: "Chip",
  tipo: "mecanismo",
  accion: "ampliar",
  titulo: "Canal",
  idea: texto,
  puntos: [],
  dato: null,
  visual_rico: true,
  visual_idea: "Abrir canal",
  confianza: 0.95,
  visual: { accion: "abrir", evidencia: texto, valor: null, certeza: 0.98, mapa: null },
};
function pedir(proveedor: string, visual = true) {
  return POST(
    new Request("https://example.invalid/api/decidir", {
      method: "POST",
      body: JSON.stringify({
        proveedor,
        brief: BRIEF_POR_DEFECTO,
        lienzo: {},
        nuevo: texto,
        ventana: texto,
        segundos: 2,
        escena: visual ? inicioVisual() : undefined,
      }),
    }),
  );
}
test("el endpoint conserva la acción de Claude y envía la capacidad explícita", async () => {
  vi.mocked(claudeJson).mockResolvedValue({
    crudo: resultado,
    modelo: "fake",
    uso: { entrada: 1, salida: 1, cacheLeidos: 0, cacheEscritos: 0 },
  });
  const respuesta = await pedir("claude");
  expect((await respuesta.json()).lectura.visual).toEqual(resultado.visual);
  expect(claudeJson).toHaveBeenCalledWith(SISTEMA_VISUAL, expect.stringContaining("MUNDO ACTUAL"), ESQUEMA_VISUAL);
});
test("GPT recibe el contrato optativo y una salida visual inválida conserva la lectura", async () => {
  vi.stubEnv("OPENAI_API_KEY", "solo-mock");
  vi.mocked(chatJson).mockResolvedValue({ ...resultado, visual: { accion: "ejecutar" } });
  const respuesta = await pedir("gpt");
  expect((await respuesta.json()).lectura).toMatchObject({ titulo: "Canal", visual: null });
  expect(vi.mocked(chatJson).mock.calls[0][3]).toBe(ESQUEMA_VISUAL);
  await pedir("gpt", false);
  expect(vi.mocked(chatJson).mock.calls[1][3]).toBe(ESQUEMA_LECTURA);
});
