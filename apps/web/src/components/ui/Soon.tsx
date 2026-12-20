import { getTranslations } from "next-intl/server";
import { LottiArt } from "@/components/lotti/LottiArt";
import styles from "./Soon.module.css";

/** Placeholder for sections that land in later milestones. */
export async function Soon({ title, children }: { title: string; children?: React.ReactNode }) {
  const t = await getTranslations("Common");
  return (
    <section className={`wrap ${styles.soon}`}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{t("soon")}</p>
      {children}
      <LottiArt pose="thinking" className={styles.lotti} sizes="220px" />
    </section>
  );
}
