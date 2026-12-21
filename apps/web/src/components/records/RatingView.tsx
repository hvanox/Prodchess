"use client";

import { Leaderboard, Mode } from "@prod-chess/contracts";
import { ArrowDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Link } from "@/i18n/navigation";
import { useSession } from "@/lib/session/SessionProvider";
import { useApi } from "@/lib/useApi";
import { LoadError, Skeleton } from "./Status";
import styles from "./Records.module.css";
import r from "./Rating.module.css";

const MODES: readonly Mode[] = ["1v1", "2v2", "4v4", "ffa"];
type Row = Leaderboard["items"][number];

export function RatingView() {
  const t = useTranslations("Rating");
  const tm = useTranslations("Modes");
  const mode = Mode.safeParse(useSearchParams().get("mode")).data ?? "1v1";
  const board = useApi(`/leaderboard?mode=${mode}`, Leaderboard);
  const session = useSession();
  const me = session.status === "user" ? session.user.username : null;
  const mine = board.data?.items.find((x) => x.user.username === me);

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{t("title")}</h1>
          <p className={styles.lead}>{t("lead")}</p>
        </div>
        <nav className={styles.tabs} aria-label={t("tabs")}>
          {MODES.map((m) => (
            <Link key={m} href={`/rating?mode=${m}`} className={styles.tab} aria-current={m === mode ? "page" : undefined} scroll={false}>
              {tm(m)}
            </Link>
          ))}
        </nav>
      </header>

      {board.status === "error" ? (
        <LoadError title={t("loadError")} error={board.error} onRetry={board.retry} retryLabel={t("retry")} />
      ) : board.status === "loading" ? (
        <>
          <div className={r.podiumGhost} aria-hidden />
          <Skeleton rows={6} />
        </>
      ) : board.data.items.length === 0 ? (
        <p className={styles.muted}>{t("empty")}</p>
      ) : (
        <>
          {me && (
            <p className={r.yourPlace}>
              {mine ? (
                <a href={`#rank-${mine.rank}`} className={r.yourLink}>
                  <span className="num">{t("yourPlace", { rank: mine.rank })}</span>
                  <ArrowDown size={16} strokeWidth={2.2} aria-hidden />
                </a>
              ) : (
                <span className={styles.muted}>{t("notListed")}</span>
              )}
            </p>
          )}
          <Podium rows={board.data.items.slice(0, 3)} />
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t("rank")}</th>
                <th scope="col">{t("player")}</th>
                <th scope="col" className={styles.right}>
                  {t("rating")}
                </th>
              </tr>
            </thead>
            <tbody>
              {board.data.items.map((row) => (
                <tr key={row.user.id} id={`rank-${row.rank}`} data-you={row.user.username === me ? "" : undefined}>
                  <td className={`num ${styles.rankCell}`}>{row.rank}</td>
                  <td>
                    <Link href={`/players/${encodeURIComponent(row.user.username)}`} className={styles.playerLink}>
                      <Avatar username={row.user.username} size={36} />
                      <span>{row.user.username}</span>
                    </Link>
                  </td>
                  <td className={`num ${styles.right} ${styles.bigNum}`}>{Math.round(row.rating)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/** Top three as steps: #2 left, #1 centre and tallest in lime, #3 right. Missing places stay empty. */
function Podium({ rows }: { rows: Row[] }) {
  const t = useTranslations("Rating");
  const byRank = (n: number) => rows.find((x) => x.rank === n);
  return (
    <section className={r.podium} aria-label={t("podium")}>
      {[2, 1, 3].map((n) => {
        const row = byRank(n);
        return (
          <div key={n} className={r.step} data-place={n}>
            {row && (
              <Link href={`/players/${encodeURIComponent(row.user.username)}`} className={r.stepWho}>
                <Avatar username={row.user.username} size={56} />
                <b>{row.user.username}</b>
              </Link>
            )}
            <div className={r.block}>
              <span className={`num ${r.blockRank}`} aria-hidden>
                {n}
              </span>
              {row && <span className={`num ${r.blockRating}`}>{Math.round(row.rating)}</span>}
            </div>
          </div>
        );
      })}
    </section>
  );
}
