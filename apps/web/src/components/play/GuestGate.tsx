"use client";

import { LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { LottiArt } from "@/components/lotti/LottiArt";
import { ButtonLink } from "@/components/ui/Button";
import { usePathname } from "@/i18n/navigation";
import { withNext } from "@/lib/next-path";
import styles from "./Play.module.css";

/** Accounts only (no guests): the play and lobby pages ask to sign in first. */
export function GuestGate() {
  const t = useTranslations("Play");
  // Back to this page (an invite link, the play setup) once signed in.
  const here = usePathname();
  return (
    <section className={`wrap ${styles.gate}`} aria-labelledby="gate-title">
      <div className={styles.gateText}>
        <h1 id="gate-title" className={styles.title}>
          {t("guestTitle")}
        </h1>
        <p className={styles.lead}>{t("guestText")}</p>
        <div className={styles.gateActions}>
          <ButtonLink href={withNext("/login", here)} icon={<LogIn size={18} strokeWidth={2.4} aria-hidden />}>
            {t("signIn")}
          </ButtonLink>
          <ButtonLink href={withNext("/register", here)} variant="dark">
            {t("register")}
          </ButtonLink>
        </div>
      </div>
      <LottiArt pose="knight" className={styles.gateLotti} sizes="240px" />
    </section>
  );
}
