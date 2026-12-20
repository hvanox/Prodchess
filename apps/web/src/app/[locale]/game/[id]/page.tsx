import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { GameView } from "@/components/game/GameView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Game");
  return { title: t("title"), robots: { index: false } };
}

/** The game itself lives entirely on the client (WebSocket); the id is read with useParams. */
export default async function Page() {
  const t = await getTranslations("Game");
  return (
    <Suspense fallback={<p className="wrap" style={{ paddingBlock: 96, color: "var(--ink-2)" }}>{t("loading")}</p>}>
      <GameView />
    </Suspense>
  );
}
