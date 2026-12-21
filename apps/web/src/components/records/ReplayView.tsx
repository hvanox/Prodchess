"use client";

import { GameRecord, type Piece } from "@prod-chess/contracts";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { startingPieces } from "@/components/board/demo";
import { Avatar } from "@/components/ui/Avatar";
import { Link } from "@/i18n/navigation";
import { geometryFor } from "@/lib/boards";
import { formatClock } from "@/lib/game/format";
import { CLASSIC_COLORS, PLAYER_COLORS, seatChipStyle } from "@/lib/players";
import { positionsFor } from "@/lib/replay/replay";
import { useApi } from "@/lib/useApi";
import { Gone, LoadError, Skeleton } from "./Status";
import styles from "./Records.module.css";
import r from "./Replay.module.css";

export function ReplayView() {
  const t = useTranslations("Replay");
  const { id } = useParams<{ id: string }>();
  const rec = useApi(`/games/${encodeURIComponent(id)}`, GameRecord);

  if (rec.status === "error" && rec.error === "game_not_found") {
    return <Gone title={t("notFoundTitle")} text={t("notFoundText")} back={{ href: "/live", label: t("toLive") }} />;
  }
  if (rec.status === "error") {
    return (
      <div className={`wrap ${styles.page}`}>
        <LoadError title={t("loadError")} error={rec.error} onRetry={rec.retry} retryLabel={t("retry")} />
      </div>
    );
  }
  if (rec.status === "loading") {
    return (
      <div className={`wrap ${styles.page}`} aria-busy>
        <p className={styles.muted}>{t("loading")}</p>
        <Skeleton rows={3} />
      </div>
    );
  }
  return <Replay record={rec.data} />;
}

/** Seats whose every piece is greyed out at this point of the game. */
function outSeats(pieces: readonly Piece[]): number[] {
  const seats = new Map<number, boolean>();
  for (const p of pieces) seats.set(p.seat, (seats.get(p.seat) ?? true) && p.dead);
  return [...seats].filter(([, dead]) => dead).map(([seat]) => seat);
}

function Replay({ record }: { record: GameRecord }) {
  const t = useTranslations("Replay");
  const tm = useTranslations("Modes");
  const tp = useTranslations("Board.pieces");
  const format = useFormatter();
  const { summary, moves } = record;
  const geometry = useMemo(() => geometryFor(summary.mode, summary.n), [summary.mode, summary.n]);
  const positions = useMemo(() => positionsFor(startingPieces(geometry), moves), [geometry, moves]);
  const total = moves.length;
  // Open at the end: people mostly come to see how it finished.
  const [ply, setPly] = useState(total);
  const go = useCallback((n: number) => setPly(Math.max(0, Math.min(total, n))), [total]);
  const colors = summary.mode === "1v1" ? CLASSIC_COLORS : PLAYER_COLORS;
  const scored = summary.mode !== "1v1";
  const name = (seat: number) => summary.players.find((p) => p.seat === seat)?.username ?? `#${seat + 1}`;
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable]") || e.altKey || e.metaKey || e.ctrlKey) return;
      const to = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: total }[e.key];
      if (to == null) return;
      e.preventDefault();
      go(to);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ply, total, go]);

  // Keep the current move in view inside the list only, never scrolling the page.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2;
  }, [ply]);

  const last = ply > 0 ? moves[ply - 1] : null;
  const pieces = positions[ply];
  const results = [...(record.results ?? [])].sort((a, b) => a.place - b.place);

  return (
    <div className={r.page}>
      <div className={r.stage}>
        <div className={r.boardWrap}>
          <Board
            geometry={geometry}
            pieces={pieces}
            seat={summary.mode === "1v1" ? 0 : null}
            lastMove={last ? { from: last.from, to: last.to } : null}
            interactive={false}
            colors={colors}
            seatLabels
            outSeats={outSeats(pieces)}
          />
        </div>
      </div>

      <aside className={r.side}>
        <header className={r.head}>
          <h1 className={r.title}>{tm(summary.mode)}</h1>
          <p className={r.meta}>
            <span className="num">{format.dateTime(new Date(summary.startedAt), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="num">
              {record.timeControl.initialSec / 60}+{record.timeControl.incrementSec}
            </span>
            <span className={styles.badge} data-tone={summary.rated ? "rated" : undefined}>
              {summary.rated ? t("rated") : t("casual")}
            </span>
          </p>
        </header>

        <div className={r.controls} role="group" aria-label={t("moves")}>
          <button type="button" className={r.ctrl} onClick={() => go(0)} disabled={ply === 0} aria-label={t("start")}>
            <ChevronFirst size={20} strokeWidth={2.2} aria-hidden />
          </button>
          <button type="button" className={r.ctrl} onClick={() => go(ply - 1)} disabled={ply === 0} aria-label={t("back")}>
            <ChevronLeft size={20} strokeWidth={2.2} aria-hidden />
          </button>
          <p className={`num ${r.position}`} aria-live="polite">
            {ply === 0 ? t("startPos") : t("position", { ply, total })}
          </p>
          <button type="button" className={r.ctrl} onClick={() => go(ply + 1)} disabled={ply === total} aria-label={t("forward")}>
            <ChevronRight size={20} strokeWidth={2.2} aria-hidden />
          </button>
          <button type="button" className={r.ctrl} onClick={() => go(total)} disabled={ply === total} aria-label={t("end")}>
            <ChevronLast size={20} strokeWidth={2.2} aria-hidden />
          </button>
        </div>
        <p className={r.keys}>{t("keys")}</p>

        <section className={r.panel} aria-labelledby="moves-title">
          <h2 id="moves-title" className={r.panelTitle}>
            {t("moves")}
          </h2>
          {total === 0 ? (
            <p className={styles.muted}>{t("noMoves")}</p>
          ) : (
            <ol ref={list} className={r.moves}>
              {moves.map((m, i) => {
                const type = positions[i].find((p) => p.cell === m.from)?.type;
                return (
                  <li key={m.ply}>
                    <button type="button" className={r.move} onClick={() => go(i + 1)} aria-current={i + 1 === ply ? "step" : undefined}>
                      <span className={`num ${r.moveNo}`}>{i + 1}</span>
                      <i style={seatChipStyle(colors[m.seat])} aria-hidden />
                      <span className={r.moveWho}>{name(m.seat)}</span>
                      <span className={`num ${r.moveCells}`}>
                        {type ? `${tp(type)} ` : ""}
                        {m.from}–{m.to}
                        {m.promo ? ` = ${tp(m.promo)}` : ""}
                      </span>
                      <span className={`num ${r.moveAt}`}>{formatClock(m.atMs)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {results.length > 0 && (
          <section className={r.panel} aria-labelledby="results-title">
            <h2 id="results-title" className={r.panelTitle}>
              {t("results")}
            </h2>
            <table className={r.results}>
              <thead>
                <tr>
                  <th scope="col">{t("place")}</th>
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
                {results.map((res) => {
                  const d = res.ratingDelta;
                  return (
                    <tr key={res.seat}>
                      <td className="num">{res.place}</td>
                      <td>
                        <Link href={`/players/${encodeURIComponent(name(res.seat))}`} className={r.resultWho}>
                          <i style={seatChipStyle(colors[res.seat])} aria-hidden />
                          <Avatar username={name(res.seat)} size={22} />
                          <span>{name(res.seat)}</span>
                        </Link>
                      </td>
                      {scored && <td className={`num ${styles.right}`}>{res.points}</td>}
                      <td className={`num ${styles.right}`} data-sign={d == null ? undefined : d > 0 ? "+" : d < 0 ? "-" : "0"}>
                        {d == null ? "—" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(Math.round(d))}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
      </aside>
    </div>
  );
}
