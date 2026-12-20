import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LobbyView } from "@/components/lobby/LobbyView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Lobby");
  return { title: t("title"), robots: { index: false } };
}

/** The lobby lives on the client (WebSocket); the code is read with useParams. */
export default async function Page() {
  const t = await getTranslations("Lobby");
  return (
    <Suspense fallback={<p className="wrap" style={{ paddingBlock: 96, color: "var(--ink-2)" }}>{t("loading")}</p>}>
      <LobbyView />
    </Suspense>
  );
}
