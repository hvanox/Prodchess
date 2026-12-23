"use client";

import { Leaderboard, LiveGames } from "@prod-chess/contracts";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/Avatar";
import { Link } from "@/i18n/navigation";
import { CLASSIC_COLORS, playerColor, seatChipStyle } from "@/lib/players";
import { useApi, type ApiState } from "@/lib/useApi";
import styles from "./Home.module.css";

function PanelShell({
  title,
  more,
  state,
  retry,
  children,
}: {
  title: string;
  more: { href: string; label: string };
  state: ApiState<unknown>;
  retry: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("Home");
  const te = useTranslations("Errors");
  return (
    <section className={styles.panel} aria-busy={state.status === "loading" || undefined}>
      <header className={styles.panelHead}>
        <h2 className={styles.panelTitle}>{title}</h2>
        <Link href={more.href} className={styles.panelMore}>
          {more.label} <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden />
        </Link>
      </header>
      {state.status === "error" ? (
        <div className={styles.panelError} role="status">
          <p>
            {t("loadError")}. {te(state.error)}
          </p>
          <button type="button" className={styles.retry} onClick={retry}>
            <RotateCw size={16} strokeWidth={2.2} aria-hidden /> {t("retry")}
          </button>
        </div>
      ) : state.status === "loading" ? (
        <ul className={styles.rows}>
          {[0, 1, 2].map((i) => (
            <li key={i} className={styles.rowSkeleton} />
          ))}
        </ul>
      ) : (
        children
      )}
    </section>
  );
}

export function LivePanel() {
  const t = useTranslations("Home");
  const tm = useTranslations("Modes");
  const live = useApi("/live", LiveGames);
  return (
    <PanelShell title={t("liveTitle")} more={{ href: "/live", label: t("liveAll") }} state={live} retry={live.retry}>
      {live.data?.items.length ? (
        <ul className={styles.rows}>
          {live.data.items.slice(0, 4).map((g) => (
            <li key={g.id}>
              <Link href={`/game/${g.id}`} className={styles.row}>
                <span className={styles.seatDots} aria-hidden>
                  {g.players.map((p) => (
                    <i key={p.seat} style={seatChipStyle(g.mode === "1v1" ? CLASSIC_COLORS[p.seat] : playerColor(p.seat))} />
                  ))}
                </span>
                <span className={styles.rowMain}>
                  <b>{tm(g.mode)}</b>
                  <span className={styles.rowSub}>{g.players.map((p) => p.username).join(" · ")}</span>
                </span>
                <span className={styles.rowMeta}>{g.rated ? t("rated") : t("casual")}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.panelEmpty}>{t("liveEmpty")}</p>
      )}
    </PanelShell>
  );
}

export function LeadersPanel() {
  const t = useTranslations("Home");
  const format = useFormatter();
  const board = useApi("/leaderboard?mode=ffa", Leaderboard);
  return (
    <PanelShell title={t("leadersTitle")} more={{ href: "/rating", label: t("leadersAll") }} state={board} retry={board.retry}>
      <ol className={styles.rows}>
        {board.data?.items.slice(0, 4).map((it) => (
          <li key={it.user.id} className={styles.row}>
            <span className={`num ${styles.rank}`}>{it.rank}</span>
            <Avatar username={it.user.username} size={36} />
            <span className={styles.rowMain}>
              <b>{it.user.username}</b>
            </span>
            <span className={`num ${styles.rowValue}`}>{format.number(Math.round(it.rating), { useGrouping: false })}</span>
          </li>
        ))}
      </ol>
    </PanelShell>
  );
}
