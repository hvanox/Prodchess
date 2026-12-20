import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "./Logo";
import { LocaleSwitch } from "./LocaleSwitch";
import { NAV_ITEMS } from "./nav-items";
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
          {/* pathname is request data on dynamic routes: stream the active state in, static links first */}
          <Suspense
            fallback={
              <ul className={styles.nav}>
                {NAV_ITEMS.map(({ key, href }) => (
                  <li key={key}>
                    <Link href={href} className={styles.navLink}>
                      {t(key)}
                    </Link>
                  </li>
                ))}
              </ul>
            }
          >
            <NavLinks />
          </Suspense>
        </nav>
        <div className={styles.end}>
          <Suspense fallback={<span className={styles.locale} aria-hidden>[Ru / En]</span>}>
            <LocaleSwitch />
          </Suspense>
          <AccountSlot />
        </div>
      </div>
    </header>
  );
}
