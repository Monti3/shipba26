import { describe, expect, it } from "vitest";
import { ensobrar, leerMensajeEstudio, type MensajeEstudio } from "../dominio/enlace";
import { inicioVisual } from "../dominio/visual";
import { emisionInicial, emitirVisual, foto } from "./emision";
import { recepcionInicial, reducirRecepcion } from "./recepcion";

/** La escena viva (/vivo?escena=1) viaja por el enlace v2: numerada y dentro de la foto. */
describe("enlace v2: mundo de la escena viva", () => {
  const mundo = { ...inicioVisual(1), rev: 3, plano: "humano" as const };

  it("el estudio manda el mundo solo si cambió, numerado, y la foto lo lleva", () => {
    const [s1, m1] = emitirVisual(emisionInicial(), mundo);
    expect(m1).toEqual([{ k: "visual", n: 1, visual: mundo }]);
    expect(emitirVisual(s1, { ...mundo })[1]).toEqual([]);
    expect(foto(s1)).toMatchObject({ k: "foto", n: 1, visual: mundo });
    // Sin escena, la foto no agrega nada (V1 queda igual que antes).
    expect(foto(emisionInicial())).not.toHaveProperty("visual");
  });

  it("el mensaje pasa la validación del cable y el celular lo aplica", () => {
    const [, [cuerpo]] = emitirVisual(emisionInicial(), mundo);
    const leido = leerMensajeEstudio(JSON.parse(JSON.stringify(ensobrar(cuerpo, "e1", 1))));
    expect(leido.ok).toBe(true);
    const [cel] = reducirRecepcion(recepcionInicial("c1"), { tipo: "mensaje", mensaje: (leido as { mensaje: MensajeEstudio }).mensaje }, 2);
    expect(cel.visual).toEqual(mundo);
    // Apagar la escena: null.
    const [, [apagar]] = emitirVisual({ ...emisionInicial(), n: 1, visual: mundo }, null);
    const [cel2] = reducirRecepcion(cel, { tipo: "mensaje", mensaje: ensobrar(apagar, "e1", 3) }, 4);
    expect(cel2.visual).toBeNull();
  });

  it("un mundo inválido no entra", () => {
    const malo = ensobrar({ k: "visual", n: 1, visual: { ...mundo, capas: 99 } } as never, "e1", 1);
    expect(leerMensajeEstudio(malo).ok).toBe(false);
  });
});
