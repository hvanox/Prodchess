"use client";

import { Profile, type Rating } from "@prod-chess/contracts";
import { MODE_ORDER } from "@/lib/modes";
import { useFormatter, useTranslations } from "next-intl";
import { CountUp } from "@/components/motion/CountUp";
import { ButtonLink } from "@/components/ui/Button";
import { useSession } from "@/lib/session/SessionProvider";
import { useApi } from "@/lib/useApi";
import styles from "./Home.module.css";

/** Segmented bar: one cell per 100 rating points across the 800–2400 band (spec §5, pixel charts). */
const SEGMENTS = 16;
const segmentsFor = (rating: number) => Math.max(1, Math.min(SEGMENTS, Math.round((rating - 800) / 100)));

export function Stats() {
  const t = useTranslations("Home");
  const tm = useTranslations("Modes");
  const format = useFormatter();
  const session = useSession();
  const profile = useApi(session.status === "user" ? `/users/${encodeURIComponent(session.user.username)}` : null, Profile);

  if (session.status === "guest") {
    return (
      <section className={styles.statsGuest} aria-labelledby="stats-title" data-enter="up">
        <div>
          <h2 id="stats-title" className={styles.statsGuestTitle}>
            {t("guestStatsTitle")}
          </h2>
          <p className={styles.muted}>{t("guestStatsText")}</p>
        </div>
        <ButtonLink href="/register" variant="dark">
          {t("register")}
        </ButtonLink>
      </section>
    );
  }

  const p = profile.data;
  const ratings: Rating[] = p ? MODE_ORDER.map((m) => p.ratings.find((r) => r.mode === m)).filter((r) => !!r) : [];
  const best = ratings.length ? Math.max(...ratings.map((r) => r.rating)) : null;
  const num = (v: number | null | undefined) => (v == null ? "—" : format.number(Math.round(v), { useGrouping: false }));

  return (
    <section className={styles.stats} aria-label={t("statsLabel")} aria-busy={!p || undefined} data-enter="up">
      <dl className={styles.statList}>
        <div className={styles.stat}>
          <dt className={styles.statLabel}>{t("bestRating")}</dt>
          <dd className={`num ${styles.statValue} ${styles.statLime}`}>
            <CountUp value={best ?? null} grouping={false} />
          </dd>
        </div>
        <div className={styles.stat}>
          <dt className={styles.statLabel}>{t("played")}</dt>
          <dd className={`num ${styles.statValue}`}>
            <CountUp value={p?.stats.played ?? null} />
          </dd>
        </div>
        <div className={styles.stat}>
          <dt className={styles.statLabel}>{t("won")}</dt>
          <dd className={`num ${styles.statValue}`}>
            <CountUp value={p?.stats.won ?? null} />
          </dd>
        </div>
      </dl>
      <div className={styles.ratings}>
        <p className={styles.ratingsTitle}>
          {t("ratingsTitle")} <span className={styles.muted}>· {t("ratingsHint")}</span>
        </p>
        <ul className={styles.ratingRows}>
          {(ratings.length ? ratings : MODE_ORDER.map((mode) => ({ mode, rating: 0, rd: 0, games: 0 }))).map((r) => (
            <li key={r.mode} className={styles.ratingRow}>
              <span className={styles.ratingMode}>{tm(r.mode)}</span>
              <span className={styles.segments} aria-hidden>
                {Array.from({ length: SEGMENTS }, (_, i) => (
                  <i key={i} data-on={r.rating && i < segmentsFor(r.rating) ? "" : undefined} />
                ))}
              </span>
              <span className={`num ${styles.ratingValue}`}>{r.rating ? num(r.rating) : "—"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
