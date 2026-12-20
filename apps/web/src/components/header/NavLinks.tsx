"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { NAV_ITEMS } from "./nav-items";
import styles from "./Header.module.css";

export function NavLinks() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  return (
    <ul className={styles.nav}>
      {NAV_ITEMS.map(({ key, href }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={key}>
            <Link href={href} className={styles.navLink} aria-current={active ? "page" : undefined}>
              {t(key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
