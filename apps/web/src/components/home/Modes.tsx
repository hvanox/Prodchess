import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { MODE_ORDER } from "@/lib/modes";
import { ModeGlyph } from "./ModeGlyph";
import styles from "./Home.module.css";

const SEATS = { "1v1": 2, "2v2": 4, "4v4": 8 } as const;

export async function Modes() {
  const t = await getTranslations("Home");
  const tm = await getTranslations("Modes");
  return (
    <section className={styles.modes} aria-labelledby="modes-title">
      <h2 id="modes-title" className={styles.sectionTitle}>
        {t("modesTitle")}
      </h2>
      <ul className={styles.modeGrid}>
        {MODE_ORDER.map((mode) => (
          <li key={mode}>
            <Link href={`/play?mode=${mode}`} className={styles.modeCard}>
              <ModeGlyph mode={mode} className={styles.modeGlyph} />
              <span className={`num ${styles.modeCode}`}>{mode === "ffa" ? "FFA" : mode}</span>
              <span className={styles.modeName}>{tm(mode)}</span>
              <span className={styles.modeDesc}>{t(`modeDesc${mode}`)}</span>
              <span className={styles.modeMeta}>
                {mode === "ffa" ? t("playersRange") : t("players", { count: SEATS[mode] })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
