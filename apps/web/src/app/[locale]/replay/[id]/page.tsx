import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ReplayView } from "@/components/records/ReplayView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Replay");
  return { title: t("title"), robots: { index: false } };
}

/** The record is fetched on the client; the id is read with useParams. */
export default async function Page() {
  const t = await getTranslations("Replay");
  return (
    <Suspense fallback={<p className="wrap" style={{ paddingBlock: 96, color: "var(--ink-2)" }}>{t("loading")}</p>}>
      <ReplayView />
    </Suspense>
  );
}
