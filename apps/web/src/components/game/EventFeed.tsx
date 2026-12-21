"use client";

import type { GameEvent, GameSnapshot } from "@prod-chess/contracts";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import type { LogEntry } from "@/lib/game/reducer";
import { seatChipStyle } from "@/lib/players";
import styles from "./Game.module.css";

/** `aborted`: a 1v1 cancelled before the first move; the server reports that as a disconnect. */
export function useEventText(game: GameSnapshot | null, aborted = false) {
  const t = useTranslations("Game.events");
  const tp = useTranslations("Board.pieces");
  const name = (seat: number) => game?.seats[seat]?.user.username ?? `#${seat + 1}`;
  // Points are an FFA and team mechanic; classic 1v1 shows captures without them.
  const scored = game?.mode !== "1v1";
  return (e: GameEvent): { seat: number; text: string; points?: number } => {
    switch (e.k) {
      case "check":
        return { seat: e.seat, text: t("check", { seat: name(e.seat), by: e.by.map(name).join(", ") }) };
      case "capture":
        return { seat: e.seat, text: t("capture", { seat: name(e.seat), victim: name(e.victim), piece: tp(e.piece) }), points: scored ? e.points : undefined };
      case "out": {
        // TODO(B7 merge): drop the disconnect mapping once OutReason carries no_first_move itself.
        const reason = aborted && e.reason === "disconnect" ? "no_first_move" : e.reason;
        return { seat: e.seat, text: t(reason, { seat: name(e.seat) }), points: scored ? e.points || undefined : undefined };
      }
      case "promote":
        return { seat: e.seat, text: t("promote", { seat: name(e.seat), piece: tp(e.piece) }) };
    }
  };
}

export function EventFeed({
  log,
  game,
  colors,
  aborted = false,
}: {
  log: LogEntry[];
  game: GameSnapshot | null;
  colors: readonly string[];
  aborted?: boolean;
}) {
  const t = useTranslations("Game.events");
  const text = useEventText(game, aborted);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight; // scroll the list only, never the page
  }, [log.length]);

  return (
    <section className={styles.panel} aria-labelledby="events-title">
      <h2 id="events-title" className={styles.panelTitle}>
        {t("title")}
      </h2>
      {log.length === 0 ? (
        <p className={styles.empty}>{t("empty")}</p>
      ) : (
        <ol ref={list} className={styles.feed} aria-live="polite">
          {log.map((entry) => {
            const line = text(entry.event);
            return (
              <li key={entry.id} className={styles.feedRow} data-kind={entry.event.k}>
                <i style={seatChipStyle(colors[line.seat])} aria-hidden />
                <span>{line.text}</span>
                {line.points ? <b className="num">{t("capturePts", { n: line.points })}</b> : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
