import { getTranslations } from "next-intl/server";
import { LottiArt } from "@/components/lotti/LottiArt";
import { Link } from "@/i18n/navigation";
import styles from "@/components/ui/Soon.module.css";

export default async function NotFound() {
  const t = await getTranslations("Common");
  return (
    <section className={`wrap ${styles.soon}`}>
      <h1 className={styles.title}>{t("notFoundTitle")}</h1>
      <p className={styles.text}>
        {t("notFoundText")} <Link href="/" style={{ color: "var(--lime)" }}>{t("toHome")}</Link>
      </p>
      <LottiArt pose="thinking" className={styles.lotti} sizes="220px" />
    </section>
  );
}
