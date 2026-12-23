"use client";

import { GamesPage, Profile, type GameSummary, type Mode } from "@prod-chess/contracts";
import { ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ModeGlyph } from "@/components/home/ModeGlyph";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { api, errorKey, type FailureCode } from "@/lib/api";
import { outcomeFor, winRate, type Outcome } from "@/lib/records";
import { useSession } from "@/lib/session/SessionProvider";
import { useApi } from "@/lib/useApi";
import { usePageTitle } from "@/lib/usePageTitle";
import { Gone, LoadError, Skeleton } from "./Status";
import styles from "./Records.module.css";
import p from "./Profile.module.css";

const MODES: readonly Mode[] = ["1v1", "2v2", "4v4", "ffa"];
/** Above this RD the rating is still settling (Glicko starts at 350). */
const PROVISIONAL_RD = 110;

export function ProfileView() {
  const t = useTranslations("Profile");
  const params = useParams<{ username: string }>();
  const username = decodeURIComponent(params.username ?? "");
  const profile = useApi(`/users/${encodeURIComponent(username)}`, Profile);

  usePageTitle(profile.data ? `${profile.data.user.username} · PRODchess` : null);

  if (profile.status === "error" && profile.error === "user_not_found") {
    return <Gone title={t("notFoundTitle")} text={t("notFoundText")} back={{ href: "/players", label: t("toPlayers") }} />;
  }
  return (
    <div className={`wrap ${styles.page}`}>
      {profile.status === "error" ? (
        <LoadError title={t("loadError")} error={profile.error} onRetry={profile.retry} retryLabel={t("retry")} />
      ) : profile.status === "loading" ? (
        <>
          <ProfileHeadGhost username={username} />
          <Skeleton rows={2} />
        </>
      ) : (
        <>
          <ProfileHead profile={profile.data} />
          <Ratings profile={profile.data} />
          <History username={profile.data.user.username} />
        </>
      )}
    </div>
  );
}

function ProfileHeadGhost({ username }: { username: string }) {
  return (
    <header className={p.head} aria-busy>
      <Avatar username={username || "?"} size={88} />
      <h1 className={styles.title}>{username}</h1>
    </header>
  );
}

function ProfileHead({ profile }: { profile: Profile }) {
  const t = useTranslations("Profile");
  const format = useFormatter();
  const session = useSession();
  const mine = session.status === "user" && session.user.username === profile.user.username;
  const rate = winRate(profile.stats);
  return (
    <header className={p.head}>
      <Avatar username={profile.user.username} size={88} />
      <div className={p.who}>
        <h1 className={styles.title}>{profile.user.username}</h1>
        <p className={p.since}>
          {t("since", { date: format.dateTime(new Date(profile.user.createdAt), { day: "numeric", month: "long", year: "numeric" }) })}
          {mine && <span className={styles.youTag}>{t("you")}</span>}
        </p>
      </div>
      <dl className={p.stats}>
        <div>
          <dt>{t("played")}</dt>
          <dd className="num">{profile.stats.played}</dd>
        </div>
        <div>
          <dt>{t("won")}</dt>
          <dd className="num">{profile.stats.won}</dd>
        </div>
        <div>
          <dt>{t("winRate")}</dt>
          <dd className="num">{rate == null ? "—" : `${rate}%`}</dd>
        </div>
      </dl>
    </header>
  );
}

function Ratings({ profile }: { profile: Profile }) {
  const t = useTranslations("Profile");
  const tm = useTranslations("Modes");
  return (
    <section className={styles.section} aria-labelledby="ratings-title">
      <h2 id="ratings-title" className={styles.sectionTitle}>
        {t("ratings")}
      </h2>
      <ul className={p.ratings}>
        {MODES.map((mode) => {
          const r = profile.ratings.find((x) => x.mode === mode);
          const games = r?.games ?? 0;
          return (
            <li key={mode} className={p.rating} data-empty={games ? undefined : ""}>
              <ModeGlyph mode={mode} className={p.ratingGlyph} />
              <span className={p.ratingMode}>{tm(mode)}</span>
              <span className={`num ${p.ratingValue}`}>{Math.round(r?.rating ?? 1500)}</span>
              <span className={`num ${p.ratingGames}`}>
                {t("games", { count: games })}
                {games > 0 && (r?.rd ?? 0) > PROVISIONAL_RD ? <span title={t("provisional")}> ?</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type HistoryState = { items: GameSummary[]; cursor: string | null; status: "loading" | "ready" | "more" | "error"; error: FailureCode | null };

function History({ username }: { username: string }) {
  const t = useTranslations("Profile");
  const [h, setH] = useState<HistoryState>({ items: [], cursor: null, status: "loading", error: null });
  const [attempt, setAttempt] = useState(0);
  const base = `/users/${encodeURIComponent(username)}/games`;

  useEffect(() => {
    const ctrl = new AbortController();
    api(base, GamesPage, { signal: ctrl.signal })
      .then((page) => setH({ items: page.items, cursor: page.nextCursor, status: "ready", error: null }))
      .catch((e) => !ctrl.signal.aborted && setH((s) => ({ ...s, status: "error", error: errorKey(e) })));
    return () => ctrl.abort();
  }, [base, attempt]);

  const more = () => {
    if (!h.cursor || h.status === "more") return;
    setH((s) => ({ ...s, status: "more" }));
    api(`${base}?cursor=${encodeURIComponent(h.cursor)}`, GamesPage)
      .then((page) => setH((s) => ({ items: [...s.items, ...page.items], cursor: page.nextCursor, status: "ready", error: null })))
      .catch((e) => setH((s) => ({ ...s, status: "error", error: errorKey(e) })));
  };

  return (
    <section className={styles.section} aria-labelledby="history-title" aria-busy={h.status === "loading" || h.status === "more" || undefined}>
      <h2 id="history-title" className={styles.sectionTitle}>
        {t("history")}
      </h2>
      {h.status === "loading" ? (
        <Skeleton rows={5} />
      ) : h.items.length === 0 && h.status !== "error" ? (
        <p className={styles.muted}>{t("historyEmpty")}</p>
      ) : (
        <ol className={p.games}>
          {h.items.map((g) => (
            <GameRow key={g.id} game={g} username={username} />
          ))}
        </ol>
      )}
      {h.status === "error" && h.error && (
        <LoadError
          title={t("loadError")}
          error={h.error}
          onRetry={() => (h.items.length ? more() : (setH((s) => ({ ...s, status: "loading" })), setAttempt((n) => n + 1)))}
          retryLabel={t("retry")}
        />
      )}
      {h.cursor && h.status !== "error" && h.status !== "loading" && (
        <div className={p.moreRow}>
          <Button variant="dark" onClick={more} disabled={h.status === "more"}>
            {h.status === "more" ? t("loadingMore") : t("more")}
          </Button>
        </div>
      )}
    </section>
  );
}

function OutcomeTag({ outcome }: { outcome: Outcome | null }) {
  const t = useTranslations("Profile");
  if (!outcome) return <span className={p.outcome}>—</span>;
  if (outcome.kind === "place")
    return (
      <span className={p.outcome} data-kind={outcome.place === 1 ? "win" : "place"}>
        {t("place", { place: outcome.place, of: outcome.of })}
      </span>
    );
  return (
    <span className={p.outcome} data-kind={outcome.kind}>
      {t(outcome.kind)}
    </span>
  );
}

function GameRow({ game, username }: { game: GameSummary; username: string }) {
  const t = useTranslations("Profile");
  const tm = useTranslations("Modes");
  const format = useFormatter();
  const date = new Date(game.startedAt);
  const me = game.players.find((x) => x.username === username);
  const others = game.players.filter((x) => x.username !== username);
  const names = (xs: typeof others) => xs.map((x) => x.username).join(", ");
  const mates = others.filter((x) => me?.team != null && x.team === me.team);
  const rivals = others.filter((x) => !mates.includes(x));
  // Teams: who was with you and who against; FFA: the table; 1v1: the opponent.
  const line =
    game.mode === "ffa"
      ? others.map((x) => x.username).join(" · ")
      : [mates.length ? t("with", { names: names(mates) }) : null, t("against", { names: names(rivals) })].filter(Boolean).join(" · ");
  return (
    <li>
      <Link href={`/replay/${encodeURIComponent(game.id)}`} className={p.game} aria-label={t("replay", { mode: tm(game.mode), date: format.dateTime(date, { day: "numeric", month: "long" }) })}>
        <ModeGlyph mode={game.mode} n={game.mode === "ffa" ? game.n : undefined} className={p.gameGlyph} />
        <span className={p.gameMode}>
          <b>{tm(game.mode)}</b>
          <span className={p.gamePlayers}>{line}</span>
        </span>
        <OutcomeTag outcome={outcomeFor(game, username)} />
        <span className={styles.badge} data-tone={game.rated ? "rated" : undefined}>
          {game.rated ? t("rated") : t("casual")}
        </span>
        <time className={`num ${p.gameDate}`} dateTime={game.startedAt}>
          {format.dateTime(date, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
        </time>
        <ChevronRight size={18} strokeWidth={2.2} className={p.gameArrow} aria-hidden />
      </Link>
    </li>
  );
}
