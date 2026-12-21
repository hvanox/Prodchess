"use client";

import type { BoardGeometry } from "@prod-chess/contracts";
import { Flag, Trophy, WifiOff } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";
import { CLASSIC_BOARD, POLY_N4_BOARD, POLY_N8_BOARD } from "@/lib/board-fixtures";
import { clockFor, viewPieces } from "@/lib/game/reducer";
import { useGame, useNow } from "@/lib/game/useGame";
import { CLASSIC_COLORS, PLAYER_COLORS } from "@/lib/players";
import { Chat } from "./Chat";
import { EventFeed } from "./EventFeed";
import { Results } from "./Results";
import { SeatList } from "./SeatList";
import styles from "./Game.module.css";

/**
 * Board geometry for a game. The server serves it at GET /boards/{classic|poly?n=}; until B5 lands the web app
 * uses the same generator output from the contract fixtures (N=4, N=8), falling back to N=8.
 */
function geometryFor(mode: string, n: number): BoardGeometry {
  if (mode === "1v1") return CLASSIC_BOARD;
  return n === 4 ? POLY_N4_BOARD : POLY_N8_BOARD;
}

/** B6: a 1v1 is cancelled when a player makes no first move within 30 s of their turn (counted on the client). */
const FIRST_MOVE_MS = 30_000;

export function GameView() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("Game");
  const te = useTranslations("Errors");
  const tm = useTranslations("Modes");
  const { state, status, move, resign, chat, dismissError } = useGame(id);
  const [confirmResign, setConfirmResign] = useState(false);
  const [showResults, setShowResults] = useState(true);
  const resultsButton = useRef<HTMLButtonElement>(null);
  const g = state.game;
  const now = useNow(!!g && state.clock.running);

  useEffect(() => {
    if (!state.error) return;
    const timer = setTimeout(dismissError, 4000);
    return () => clearTimeout(timer);
  }, [state.error, dismissError]);

  const geometry = useMemo(() => (g ? geometryFor(g.mode, g.n) : null), [g]);
  const colors = g?.mode === "1v1" ? CLASSIC_COLORS : PLAYER_COLORS;

  if (!g || !geometry) {
    const notFound = state.error === "game_not_found";
    return (
      <div className={`wrap ${styles.loading}`} aria-busy={!notFound}>
        <p>{notFound ? t("notFound") : t("loading")}</p>
      </div>
    );
  }

  const you = g.yourSeat;
  const spectator = you == null;
  const yourTurn = !spectator && g.turnSeat === you && g.seats[you].status === "alive" && !state.results;
  const offline = status !== "open";
  const turnName = g.seats[g.turnSeat]?.user.username ?? "";
  const winner = state.results?.find((r) => r.place === 1);
  const mine = state.results && you != null ? state.results.find((r) => r.seat === you) : null;
  const headline = state.results
    ? state.aborted
      ? t("over.aborted")
      : mine
      ? t("over.you", { n: mine.place })
        : t("over.winner", { name: (winner && g.seats[winner.seat]?.user.username) ?? "—" })
    : yourTurn
      ? t("yourTurn")
      : t("turnOf", { name: turnName });

  return (
    <div className={`${styles.page}`}>
      <div className={styles.stage}>
        <div className={styles.boardWrap} data-your-turn={yourTurn ? "" : undefined}>
          <Board
            geometry={geometry}
            pieces={viewPieces(state)}
            legalMoves={yourTurn && !state.pending && !offline ? g.legalMoves : []}
            seat={you}
            lastMove={state.pending ? { from: state.pending.from, to: state.pending.to } : state.lastMove}
            interactive={!spectator}
            onMove={move}
            colors={colors}
            seatLabels
            turnSeat={state.results ? null : g.turnSeat}
            outSeats={g.seats.filter((s) => s.status === "out").map((s) => s.seat)}
          />
          {state.results && showResults && (
            <Results
              results={state.results}
              aborted={state.aborted}
              game={g}
              colors={colors}
              onClose={() => {
                setShowResults(false);
                // return focus to the button that reopens the results
                requestAnimationFrame(() => resultsButton.current?.focus());
              }}
            />
          )}
        </div>
      </div>

      <aside className={styles.side} aria-label={t("title")}>
        <header className={styles.sideHead}>
          <div className={styles.metaRow}>
            <span className={styles.mode}>{tm(g.mode)}</span>
            <span className={`num ${styles.round}`}>{t("round", { n: g.round })}</span>
            {spectator && <span className={styles.watchTag}>{t("spectatingShort")}</span>}
            <span className={styles.conn} data-status={status} role="status">
              {offline && <WifiOff size={14} aria-hidden />}
              {t(`status.${status}`)}
            </span>
          </div>
          <div className={styles.turnRow}>
            <p className={styles.turn} data-yours={yourTurn ? "" : undefined} aria-live="polite">
              {headline}
            </p>
            {!spectator && !state.results && g.seats[you].status === "alive" && (
              <div className={styles.resign}>
                {confirmResign ? (
                  <>
                    <span>{t("resignConfirm")}</span>
                    <Button
                      variant="dark"
                      onClick={() => {
                        setConfirmResign(false);
                        resign();
                      }}
                    >
                      {t("resignYes")}
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmResign(false)}>
                      {t("resignNo")}
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" icon={<Flag size={16} aria-hidden />} onClick={() => setConfirmResign(true)}>
                    {t("resign")}
                  </Button>
                )}
              </div>
            )}
            {state.results && !showResults && (
              <Button ref={resultsButton} variant="dark" icon={<Trophy size={16} aria-hidden />} onClick={() => setShowResults(true)}>
                {t("over.show")}
              </Button>
            )}
          </div>
          {yourTurn && g.round === 1 && (
            <p className={styles.firstMove}>
              {g.mode === "1v1"
                ? t("firstMoveAbort", { s: Math.max(0, Math.ceil((FIRST_MOVE_MS - (now - state.clock.at)) / 1000)) })
                : t("firstMove")}
            </p>
          )}
          <div className={styles.toast} role="alert">
            {state.error && te(state.error)}
          </div>
        </header>

        <SeatList game={g} colors={colors} clock={(seat) => clockFor(state, seat, now)} finished={!!state.results} />

        <EventFeed log={state.log} game={g} colors={colors} aborted={state.aborted} />
        <Chat entries={state.chat} colors={colors} canWrite={!spectator} error={state.chatError} onSend={chat} />

      </aside>
    </div>
  );
}
