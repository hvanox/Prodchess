"use client";

import { LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { LottiArt } from "@/components/lotti/LottiArt";
import { ButtonLink } from "@/components/ui/Button";
import styles from "./Play.module.css";

/** Accounts only (no guests): the play and lobby pages ask to sign in first. */
export function GuestGate() {
  const t = useTranslations("Play");
  return (
    <section className={`wrap ${styles.gate}`} aria-labelledby="gate-title">
      <div className={styles.gateText}>
        <h1 id="gate-title" className={styles.title}>
          {t("guestTitle")}
        </h1>
        <p className={styles.lead}>{t("guestText")}</p>
        <div className={styles.gateActions}>
          <ButtonLink href="/login" icon={<LogIn size={18} strokeWidth={2.4} aria-hidden />}>
            {t("signIn")}
          </ButtonLink>
          <ButtonLink href="/register" variant="dark">
            {t("register")}
          </ButtonLink>
        </div>
      </div>
      <LottiArt pose="knight" className={styles.gateLotti} sizes="240px" />
    </section>
  );
}
