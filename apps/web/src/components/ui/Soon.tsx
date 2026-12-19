import { getTranslations } from "next-intl/server";
import { Lotti } from "@/components/lotti/Lotti";
import styles from "./Soon.module.css";

/** Placeholder for sections that land in later milestones. */
export async function Soon({ title }: { title: string }) {
  const t = await getTranslations("Common");
  return (
    <section className={`wrap ${styles.soon}`}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{t("soon")}</p>
      <Lotti className={styles.lotti} />
    </section>
  );
}
