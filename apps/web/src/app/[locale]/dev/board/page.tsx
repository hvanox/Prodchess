import type { Metadata } from "next";
import { BoardShowcase } from "@/components/board/BoardShowcase";

export const metadata: Metadata = { title: "Board showcase", robots: { index: false, follow: false } };

/** Dev-only showcase of the board renderer on contract fixtures (not linked from the UI). */
export default function Page() {
  return <BoardShowcase />;
}
