import type { Metadata, Viewport } from "next";
import { Geologica, Martian_Mono } from "next/font/google";
import "./globals.css";

const geologica = Geologica({
  variable: "--font-geologica",
  subsets: ["latin"],
  axes: ["SHRP"],
});

const martian = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin"],
  weight: ["300", "400"],
});

export const metadata: Metadata = {
  title: "LiveGuide · La presentación se arma a la velocidad de tu voz",
  description:
    "Mientras hablás, LiveGuide genera slides interactivas, corta cada idea en un reel y publica la charla entera.",
};

export const viewport: Viewport = {
  themeColor: "#05060a",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geologica.variable} ${martian.variable}`}>
      <body>{children}</body>
    </html>
  );
}
