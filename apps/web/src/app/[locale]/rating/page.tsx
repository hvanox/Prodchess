import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { RatingView } from "@/components/records/RatingView";
import { publicMetadata } from "@/lib/seo";

export const generateMetadata = () => publicMetadata("rating");

/** The mode tab lives in ?mode=, read with useSearchParams on the client. */
export default async function Page() {
  const t = await getTranslations("Rating");
  return (
    <Suspense fallback={<div className="wrap" style={{ paddingBlock: 40 }}><h1 style={{ margin: 0 }}>{t("title")}</h1></div>}>
      <RatingView />
    </Suspense>
  );
}
