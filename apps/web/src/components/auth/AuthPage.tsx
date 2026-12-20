import { getTranslations } from "next-intl/server";
import { LottiArt } from "@/components/lotti/LottiArt";
import { ModeGlyph } from "@/components/home/ModeGlyph";
import type { AuthMode } from "@/lib/auth-validate";
import { AuthForm } from "./AuthForm";
import { RedirectIfSignedIn } from "./RedirectIfSignedIn";
import styles from "./Auth.module.css";

export async function AuthPage({ mode }: { mode: AuthMode }) {
  const t = await getTranslations("Auth");
  const login = mode === "login";
  return (
    <div className={`wrap ${styles.page}`}>
      <RedirectIfSignedIn />
      <div className={styles.formCol}>
        <div>
          <h1 className={styles.title}>{login ? t("loginTitle") : t("registerTitle")}</h1>
          <p className={styles.lead}>{login ? t("loginLead") : t("registerLead")}</p>
        </div>
        <AuthForm mode={mode} />
      </div>
      <div className={styles.art} aria-hidden>
        <ModeGlyph mode="4v4" className={styles.artBoard} />
        <LottiArt pose="knight" className={styles.artLotti} priority sizes="360px" />
      </div>
    </div>
  );
}
