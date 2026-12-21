import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { RatingView } from "@/components/records/RatingView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Rating");
  return { title: t("title") };
}

/** The mode tab lives in ?mode=, read with useSearchParams on the client. */
export default async function Page() {
  const t = await getTranslations("Rating");
  return (
    <Suspense fallback={<div className="wrap" style={{ paddingBlock: 40 }}><h1 style={{ margin: 0 }}>{t("title")}</h1></div>}>
      <RatingView />
    </Suspense>
  );
}
