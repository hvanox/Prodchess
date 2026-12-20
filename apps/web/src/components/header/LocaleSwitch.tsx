"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALES, type Locale } from "@/i18n/locales";
import styles from "./Header.module.css";

const LABEL: Record<Locale, string> = { ru: "Ru", en: "En" };
const NAME: Record<Locale, string> = { ru: "Русский", en: "English" };

/** `[Ru/En]` switch as on prodcontest.com. */
export function LocaleSwitch() {
  const t = useTranslations("Header");
  const current = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <div className={styles.locale} role="group" aria-label={t("language")} aria-busy={pending || undefined}>
      <span aria-hidden>[</span>
      {LOCALES.map((l, i) => (
        <span key={l} className={styles.localeItem}>
          {i > 0 && <span aria-hidden>/</span>}
          <button
            type="button"
            lang={l}
            className={styles.localeBtn}
            aria-pressed={l === current}
            aria-label={l === current ? NAME[l] : t("switchTo", { lang: NAME[l] })}
            onClick={() => l !== current && start(() => router.replace(pathname, { locale: l, scroll: false }))}
          >
            {LABEL[l]}
          </button>
        </span>
      ))}
      <span aria-hidden>]</span>
    </div>
  );
}
