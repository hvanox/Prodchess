import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlayersView } from "@/components/records/PlayersView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Players");
  return { title: t("title") };
}

export default function Page() {
  return <PlayersView />;
}
