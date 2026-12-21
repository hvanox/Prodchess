"use client";

import type { GameSnapshot, SeatState } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/Avatar";
import { formatClock } from "@/lib/game/format";
import { seatChipStyle } from "@/lib/players";
import styles from "./Game.module.css";

export function SeatList({
  game,
  colors,
  clock,
  finished = false,
}: {
  game: GameSnapshot;
  colors: readonly string[];
  clock: (seat: number) => number;
  /** game over: nobody is to move any more */
  finished?: boolean;
}) {
  const t = useTranslations("Game");
  return (
    <ol
      className={styles.seats}
      data-dense={game.seats.length >= 6 ? "" : undefined}
      data-unscored={game.mode === "1v1" ? "" : undefined}
    >
      {game.seats.map((s: SeatState) => {
        const active = !finished && s.status === "alive" && game.turnSeat === s.seat;
        const ms = clock(s.seat);
        const name = s.user.username;
        return (
          <li
            key={s.seat}
            className={styles.seat}
            data-active={active ? "" : undefined}
            data-out={s.status === "out" ? "" : undefined}
            data-low={active && ms < 20_000 ? "" : undefined}
            aria-current={active ? "step" : undefined}
          >
            <span className={`num ${styles.seatNo}`} style={seatChipStyle(colors[s.seat])}>
              {s.seat + 1}
            </span>
            <Avatar username={name} size={28} />
            <span className={styles.seatName}>
              <b>{name}</b>
              <span className={styles.seatMeta}>
                {game.yourSeat === s.seat && <span className={styles.youTag}>{t("you")}</span>}
                {s.team != null && <span>{t("team", { n: s.team + 1 })}</span>}
                {s.status === "out" && <span className={styles.outTag}>{t("out")}</span>}
              </span>
            </span>
            {game.mode !== "1v1" && (
              <span className={`num ${styles.seatPoints}`} title={t("pointsLabel")}>
                {s.points}
              </span>
            )}
            <span className={`num ${styles.clock}`} role="timer" aria-label={t("clockLabel", { name })}>
              {formatClock(ms)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
