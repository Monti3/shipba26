import { describe, expect, it } from "vitest";
import { origenDelKit } from "@/lib/documento";

const sitio = (url: string) => new URL(url);

describe("origenDelKit", () => {
  it("usa el propio sitio en producción y en local", () => {
    expect(origenDelKit(sitio("http://localhost:3000/vivo"))).toBe("http://localhost:3000");
    expect(origenDelKit(sitio("https://liveguide-seven.vercel.app/vivo"))).toBe("https://liveguide-seven.vercel.app");
  });

  it("en una versión de prueba protegida usa el sitio público", () => {
    expect(origenDelKit(sitio("https://liveguide-git-mateo-youtube-talk-monti3s-projects.vercel.app/vivo"))).toBe(
      "https://liveguide-seven.vercel.app",
    );
  });
});
