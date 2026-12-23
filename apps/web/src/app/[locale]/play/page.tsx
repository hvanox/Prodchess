import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DemoGames } from "@/components/game/DemoGames";
import styles from "@/components/play/Play.module.css";
import { PlayView } from "@/components/play/PlayView";
import { publicMetadata } from "@/lib/seo";

export const generateMetadata = () => publicMetadata("play");

export default async function Page() {
  const t = await getTranslations("Play");
  return (
    <>
      {/* useSearchParams reads ?mode= on the client; the heading is in the HTML either way */}
      <Suspense
        fallback={
          <div className={`wrap ${styles.page}`}>
            <header className={styles.head}>
              <h1 className={styles.title}>{t("title")}</h1>
              <p className={styles.lead}>{t("lead")}</p>
            </header>
          </div>
        }
      >
        <PlayView />
      </Suspense>
      <div className="wrap">
        <DemoGames />
      </div>
    </>
  );
}
