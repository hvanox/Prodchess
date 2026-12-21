"use client";

import { Leaderboard } from "@prod-chess/contracts";
import { ArrowRight, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Link, useRouter } from "@/i18n/navigation";
import { useSession } from "@/lib/session/SessionProvider";
import { useApi } from "@/lib/useApi";
import { Skeleton } from "./Status";
import styles from "./Records.module.css";
import r from "./Rating.module.css";

const NAME = /^[a-zA-Z0-9_]{3,20}$/;

/** /players: open a profile by name, plus a short list of the strongest to click into. */
export function PlayersView() {
  const t = useTranslations("Players");
  const router = useRouter();
  const session = useSession();
  const id = useId();
  const [invalid, setInvalid] = useState(false);
  const top = useApi("/leaderboard?mode=ffa", Leaderboard);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim().replace(/^@/, "");
    if (!NAME.test(name)) return setInvalid(true);
    router.push(`/players/${encodeURIComponent(name)}`);
  };

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{t("title")}</h1>
          <p className={styles.lead}>{t("lead")}</p>
        </div>
        {session.status === "user" && (
          <ButtonLink href={`/players/${encodeURIComponent(session.user.username)}`} variant="dark" icon={<UserRound size={18} strokeWidth={2.2} aria-hidden />}>
            {t("you")}
          </ButtonLink>
        )}
      </header>

      <form className={r.find} onSubmit={onSubmit} noValidate>
        <label htmlFor={`${id}-name`} className={r.findLabel}>
          {t("label")}
        </label>
        <div className={r.findRow}>
          <input
            id={`${id}-name`}
            name="name"
            className={r.findInput}
            placeholder={t("placeholder")}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-msg`}
            onChange={() => invalid && setInvalid(false)}
          />
          <Button type="submit" icon={<ArrowRight size={18} strokeWidth={2.4} aria-hidden />}>
            {t("find")}
          </Button>
        </div>
        <p id={`${id}-msg`} className={r.findMsg} role="status">
          {invalid ? t("invalid") : null}
        </p>
      </form>

      <section className={styles.section} aria-labelledby="top-title">
        <div className={r.topHead}>
          <h2 id="top-title" className={styles.sectionTitle}>
            {t("top")}
          </h2>
          <ButtonLink href="/rating?mode=ffa" variant="ghost">
            {t("toRating")}
          </ButtonLink>
        </div>
        {top.status === "ready" ? (
          <ol className={r.mini}>
            {top.data.items.slice(0, 6).map((row) => (
              <li key={row.user.id}>
                <Link href={`/players/${encodeURIComponent(row.user.username)}`} className={r.miniRow}>
                  <span className={`num ${styles.muted}`}>{row.rank}</span>
                  <Avatar username={row.user.username} size={36} />
                  <b>{row.user.username}</b>
                  <span className={`num ${r.miniRating}`}>{Math.round(row.rating)}</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : top.status === "loading" ? (
          <Skeleton rows={3} />
        ) : null}
      </section>
    </div>
  );
}
