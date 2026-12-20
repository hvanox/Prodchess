import { ArrowRight, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LottiArt } from "@/components/lotti/LottiArt";
import { ButtonLink } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { Greeting } from "./Greeting";
import { ModeGlyph } from "./ModeGlyph";
import styles from "./Home.module.css";

export async function Hero() {
  const t = await getTranslations("Home");
  // Split the question on words so long en/ru strings still wrap naturally inside the masks.
  const words = t("title").split(" ");
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.heroText}>
        <Greeting />
        <h1 id="home-title" className={styles.title}>
          {words.map((w, i) => (
            <span key={i}>
              {i > 0 && " "}
              <span data-mask className={styles.word}>
                <span data-enter="line">{w}</span>
              </span>
            </span>
          ))}
        </h1>
        <div className={styles.heroActions} data-enter="up">
          <ButtonLink href="/play" icon={<Search size={20} strokeWidth={2.4} aria-hidden />}>
            {t("findGame")}
          </ButtonLink>
          <ButtonLink href="/live" variant="ghost">
            {t("watch")}
          </ButtonLink>
        </div>
        <p className={styles.heroNote} data-enter="up">
          {t("guestHello")}
        </p>
      </div>

      <Link href="/play?mode=ffa" className={styles.feature} data-enter="card">
        <ModeGlyph mode="ffa" n={8} className={styles.featureBoard} />
        <div className={styles.featureText}>
          <p className={styles.featureTitle}>{t("featureTitle")}</p>
          <p className={`num ${styles.featureNumber}`} aria-hidden>
            {t("featureNumber")}
          </p>
          <span className={styles.featureLink}>
            {t("featureLink")} <ArrowRight size={18} strokeWidth={2.4} aria-hidden />
          </span>
        </div>
        <div className={styles.featureArt} data-enter="pop">
          <LottiArt pose="queen" className={styles.featureLotti} priority sizes="(max-width: 600px) 160px, 260px" />
        </div>
      </Link>
    </section>
  );
}
