"use client";

import type { DrawReason, GameSnapshot, SeatResult } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink, Button } from "@/components/ui/Button";
import { playAgainHref } from "@/lib/play/options";
import { seatChipStyle } from "@/lib/players";
import styles from "./Game.module.css";

export function Results({
  title,
  results,
  aborted = false,
  draw = null,
  game,
  colors,
  onClose,
}: {
  /** how it ended for the viewer, in one line */
  title: string;
  results: SeatResult[];
  aborted?: boolean;
  draw?: DrawReason | null;
  game: GameSnapshot;
  colors: readonly string[];
  onClose: () => void;
}) {
  const t = useTranslations("Game.over");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const sorted = [...results].sort((a, b) => a.place - b.place);
  const scored = game.mode !== "1v1";

  return (
    <section className={styles.results} role="dialog" aria-modal="false" aria-labelledby="results-title">
      <div className={styles.resultsCard}>
        <h2 id="results-title" ref={heading} tabIndex={-1} className={styles.resultsTitle}>
          {title}
        </h2>
        {(aborted || draw) && <p className={styles.resultsNote}>{draw ? t(`drawBy.${draw}`) : t("abortedText")}</p>}
        <table className={styles.resultsTable}>
          <thead>
            <tr>
              <th scope="col">{t("placeCol")}</th>
              <th scope="col">{t("player")}</th>
              {scored && (
                <th scope="col" className={styles.right}>
                  {t("points")}
                </th>
              )}
              <th scope="col" className={styles.right}>
                {t("rating")}
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const user = game.seats[r.seat]?.user.username ?? `#${r.seat + 1}`;
              const delta = r.ratingDelta;
              return (
                <tr key={r.seat} data-you={r.seat === game.yourSeat ? "" : undefined}>
                  <td className={`num ${styles.place}`}>{r.place}</td>
                  <td>
                    <span className={styles.resultsPlayer}>
                      <i style={seatChipStyle(colors[r.seat])} aria-hidden />
                      <Avatar username={user} size={28} />
                      {user}
                    </span>
                  </td>
                  {scored && <td className={`num ${styles.right}`}>{r.points}</td>}
                  <td className={`num ${styles.right}`} data-sign={delta == null ? undefined : delta > 0 ? "+" : delta < 0 ? "-" : "0"}>
                    {delta == null ? "—" : `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${Math.abs(Math.round(delta))}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={styles.resultsActions}>
          <ButtonLink href={playAgainHref(game)}>{t("again")}</ButtonLink>
          <Button variant="dark" onClick={onClose}>
            {t("toBoard")}
          </Button>
          {!aborted && (
            <ButtonLink href={`/replay/${encodeURIComponent(game.gameId)}`} variant="ghost">
              {t("replay")}
            </ButtonLink>
          )}
        </div>
      </div>
    </section>
  );
}
