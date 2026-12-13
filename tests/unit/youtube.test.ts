import { describe, expect, it } from "vitest";
import { leerLinkYoutube } from "@/lib/youtube";

const ID = "dQw4w9WgXcQ";

describe("link de YouTube", () => {
  it("entiende las formas comunes", () => {
    for (const l of [
      `https://www.youtube.com/watch?v=${ID}`,
      `youtube.com/watch?v=${ID}&list=abc`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}?si=xyz`,
      `https://www.youtube.com/live/${ID}`,
      `https://www.youtube.com/embed/${ID}`,
      ` https://youtu.be/${ID} `,
    ])
      expect(leerLinkYoutube(l), l).toEqual({ id: ID, desdeS: 0 });
  });

  it("respeta el minuto del link", () => {
    expect(leerLinkYoutube(`https://youtu.be/${ID}?t=90`)?.desdeS).toBe(90);
    expect(leerLinkYoutube(`https://youtu.be/${ID}?t=90s`)?.desdeS).toBe(90);
    expect(leerLinkYoutube(`https://youtu.be/${ID}?t=1h2m3s`)?.desdeS).toBe(3723);
  });

  it("rechaza lo que no es un video de YouTube", () => {
    for (const l of ["", "hola", "https://youtube.com/@canal", `https://youtube.com.malo.io/watch?v=${ID}`, "https://youtu.be/corto", `https://vimeo.com/${ID}`])
      expect(leerLinkYoutube(l), l).toBeNull();
  });
});
