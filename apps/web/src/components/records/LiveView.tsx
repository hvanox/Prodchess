"use client";

import { LiveGames, type GameSummary, type Mode } from "@prod-chess/contracts";
import { Eye } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ModeGlyph } from "@/components/home/ModeGlyph";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { api, errorKey, type FailureCode } from "@/lib/api";
import { LoadError, Skeleton } from "./Status";
import styles from "./Records.module.css";
import l from "./Live.module.css";

const MODES: readonly Mode[] = ["1v1", "2v2", "4v4", "ffa"];
const REFRESH_MS = 15_000;

type LiveState = { games: GameSummary[] | null; error: FailureCode | null; at: number };

/** GET /live, refreshed on a timer; the last list stays on screen while the next one loads. */
function useLive() {
  const [s, setS] = useState<LiveState>({ games: null, error: null, at: 0 });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ctrl = new AbortController();
    const load = () => {
      ctrl.abort();
      ctrl = new AbortController();
      api("/live", LiveGames, { signal: ctrl.signal })
        .then((d) => setS({ games: d.items, error: null, at: Date.now() }))
        .catch((e) => !ctrl.signal.aborted && setS((p) => ({ ...p, error: errorKey(e) })));
    };
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    return () => {
      clearInterval(id);
      ctrl.abort();
    };
  }, [attempt]);
  return { ...s, retry: () => setAttempt((n) => n + 1) };
}

export function LiveView() {
  const t = useTranslations("Live");
  const tm = useTranslations("Modes");
  const live = useLive();
  const games = live.games ?? [];

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t("title")}</h1>
        <p className={l.onAir}>
          <i aria-hidden /> {t("onAir")} · <span className={styles.muted}>{t("updated")}</span>
        </p>
      </header>

      {live.games === null && live.error ? (
        <LoadError title={t("loadError")} error={live.error} onRetry={live.retry} retryLabel={t("retry")} />
      ) : live.games === null ? (
        <>
          <div className={l.summaryGhost} aria-hidden />
          <Skeleton rows={3} />
        </>
      ) : (
        <>
          <section className={l.summary} aria-live="polite">
            <p className={l.count}>
              <span className={`num ${l.countNum}`}>{games.length}</span>
              <span className={l.countText}>{t("countText", { count: games.length })}</span>
            </p>
            <ul className={l.byMode}>
              {MODES.map((m) => {
                const n = games.filter((g) => g.mode === m).length;
                return (
                  <li key={m} data-empty={n ? undefined : ""}>
                    <ModeGlyph mode={m} className={l.byModeGlyph} />
                    <span>{tm(m)}</span>
                    <b className="num">{n}</b>
                  </li>
                );
              })}
            </ul>
          </section>

          {games.length === 0 ? (
            <div className={l.empty}>
              <p className={styles.statusText}>{t("empty")}</p>
              <ButtonLink href="/play">{t("toPlay")}</ButtonLink>
            </div>
          ) : (
            <ol className={l.list}>
              {games.map((g) => (
                <LiveRow key={g.id} game={g} now={live.at} />
              ))}
            </ol>
          )}
          {live.error && <p className={l.stale}>{t("loadError")}</p>}
        </>
      )}
    </div>
  );
}

/** `now`: when the list was fetched, so "started 4 minutes ago" moves on with each refresh. */
function LiveRow({ game, now }: { game: GameSummary; now: number }) {
  const t = useTranslations("Live");
  const tm = useTranslations("Modes");
  const format = useFormatter();
  const shown = game.players.slice(0, 5);
  return (
    <li>
      <Link href={`/game/${encodeURIComponent(game.id)}`} className={l.row}>
        <ModeGlyph mode={game.mode} n={game.mode === "ffa" ? game.n : undefined} className={l.rowGlyph} />
        <span className={l.faces} aria-hidden>
          {shown.map((p) => (
            <Avatar key={p.seat} username={p.username} size={36} className={l.face} />
          ))}
        </span>
        <span className={l.rowMain}>
          <b>{tm(game.mode)}</b>
          <span className={l.rowPlayers}>{game.players.map((p) => p.username).join(" · ")}</span>
        </span>
        <span className={styles.badge} data-tone={game.rated ? "rated" : undefined}>
          {game.rated ? t("rated") : t("casual")}
        </span>
        <span className={l.ago}>{t("started", { ago: format.relativeTime(new Date(game.startedAt), now) })}</span>
        <span className={l.watch}>
          <Eye size={16} strokeWidth={2.2} aria-hidden /> {t("watch")}
        </span>
      </Link>
    </li>
  );
}
