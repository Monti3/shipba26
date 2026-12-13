import type { Metadata } from "next";
import { MisCharlas } from "@/components/charlas/MisCharlas";

export const metadata: Metadata = {
  title: "LiveGuide · Mis charlas",
  description: "Las charlas que diste con tu cuenta: slides, reels y publicación.",
};

export default function PaginaMisCharlas() {
  return <MisCharlas />;
}
