import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DemoGames } from "@/components/game/DemoGames";
import { Soon } from "@/components/ui/Soon";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Nav");
  return { title: t("play") };
}

export default async function Page() {
  const t = await getTranslations("Nav");
  return (
    <Soon title={t("play")}>
      <DemoGames />
    </Soon>
  );
}
