import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoardShowcase } from "@/components/board/BoardShowcase";

export const metadata: Metadata = { title: "Board showcase", robots: { index: false, follow: false } };

/** Dev-only showcase of the board renderer on contract fixtures (not linked from the UI). */
export default function Page() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_API_MOCK !== "1") notFound();
  return <BoardShowcase />;
}
