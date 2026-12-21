import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LiveView } from "@/components/records/LiveView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Live");
  return { title: t("title") };
}

export default function Page() {
  return <LiveView />;
}
