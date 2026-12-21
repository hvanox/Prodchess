import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DemoGames } from "@/components/game/DemoGames";
import { PlayView } from "@/components/play/PlayView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Nav");
  return { title: t("play") };
}

export default function Page() {
  return (
    <>
      {/* useSearchParams reads ?mode= on the client */}
      <Suspense>
        <PlayView />
      </Suspense>
      <div className="wrap">
        <DemoGames />
      </div>
    </>
  );
}
