import type { Metadata } from "next";
import "@fontsource-variable/space-grotesk";
import "@xyflow/react/dist/style.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "LiveGuide · motor de slides",
  description: "Prototipo: slides que se generan en vivo mientras habla el speaker.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="h-full">{children}</body>
    </html>
  );
}
