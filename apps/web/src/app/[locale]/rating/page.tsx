import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Soon } from "@/components/ui/Soon";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Nav");
  return { title: t("rating") };
}

export default async function Page() {
  const t = await getTranslations("Nav");
  return <Soon title={t("rating")} />;
}
