"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import styles from "./Header.module.css";

/** Signed-out state for F1; F2 swaps in the session-aware avatar. */
export function AccountSlot() {
  const t = useTranslations("Header");
  return (
    <Link href="/login" className={styles.signIn}>
      {t("signIn")}
    </Link>
  );
}
