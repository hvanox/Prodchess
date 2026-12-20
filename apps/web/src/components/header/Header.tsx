import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "./Logo";
import { LocaleSwitch } from "./LocaleSwitch";
import { NavLinks } from "./NavLinks";
import { AccountSlot } from "./AccountSlot";
import styles from "./Header.module.css";

export async function Header() {
  const t = await getTranslations("Nav");
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.logo} aria-label={t("home")}>
          <Wordmark />
        </Link>
        <nav aria-label={t("label")} className={styles.navWrap}>
          <NavLinks />
        </nav>
        <div className={styles.end}>
          <LocaleSwitch />
          <AccountSlot />
        </div>
      </div>
    </header>
  );
}
