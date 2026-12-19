import { getTranslations } from "next-intl/server";
import { Soon } from "@/components/ui/Soon";

export default async function Home() {
  const t = await getTranslations("Nav");
  return <Soon title={t("play")} />;
}
