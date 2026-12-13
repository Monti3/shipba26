import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";

export const metadata: Metadata = {
  title: "LiveGuide · En vivo",
  description: "Estudio en vivo: cámara, micrófono, motor de generación visual y reels.",
};

export default function LayoutVivo({ children }: LayoutProps<"/vivo">) {
  return <div className="h-dvh">{children}</div>;
}
