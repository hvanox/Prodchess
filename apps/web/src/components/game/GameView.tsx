"use client";

import { Flag, Trophy, WifiOff } from "lucide-react";
import { GameRecord, type GameSnapshot } from "@prod-chess/contracts";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";
import { Gone, LoadError } from "@/components/records/Status";
import { useRouter } from "@/i18n/navigation";
import { useBoard } from "@/lib/boards";
import { verdictFor } from "@/lib/game/outcome";
import { checkCells, clockFor, type GameState, viewPieces } from "@/lib/game/reducer";
import { useGame, useNow } from "@/lib/game/useGame";
import { CLASSIC_COLORS, PLAYER_COLORS } from "@/lib/players";
import { useApi } from "@/lib/useApi";
import { usePageTitle } from "@/lib/usePageTitle";
import { Chat } from "./Chat";
import { EventFeed } from "./EventFeed";
import { Results } from "./Results";
import { SeatList } from "./SeatList";
import styles from "./Game.module.css";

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

  useEffect(() => {
    if (!state.error) return;
    const timer = setTimeout(dismissError, 4000);
    return () => clearTimeout(timer);
  }, [state.error, dismissError]);

  const board = useBoard(g);
  const you = g?.yourSeat ?? null;
  const spectator = you == null;
  const yourTurn = !!g && !spectator && g.turnSeat === you && g.seats[you].status === "alive" && !state.results;

  // People wait for their turn in another tab: say so in the tab's title.
  usePageTitle(yourTurn ? `● ${t("yourTurn")} · PRODchess` : null);

  const colors = g?.mode === "1v1" ? CLASSIC_COLORS : PLAYER_COLORS;

  // also when it ended while we were offline: the board on screen is stale, its replay is not
  if (state.missing && !state.results) return <NotRunning id={id} />;
  if (board.status === "error") {
    return (
      <div className={`wrap ${styles.loading}`}>
        <LoadError title={t("boardError")} error={board.error} onRetry={board.retry} retryLabel={t("retry")} />
      </div>
    );
  }
  if (!g || board.status !== "ready") {
    return (
      <div className={`wrap ${styles.loading}`} aria-busy>
        <p role="status">{status === "reconnecting" ? t("status.reconnecting") : t("loading")}</p>
      </div>
    );
  }

  const offline = status !== "open";
  const turnName = g.seats[g.turnSeat]?.user.username ?? "";
  const verdict = state.results && verdictFor(g, state.results, state.aborted);
  const headline = verdict
    ? t(`over.${verdict.kind}`, "n" in verdict ? { n: verdict.n } : "name" in verdict ? { name: verdict.name } : {})
    : yourTurn
      ? t("yourTurn")
      : t("turnOf", { name: turnName });

  return (
    <div className={`${styles.page}`}>
      <div className={styles.stage}>
        <div className={styles.boardWrap} data-your-turn={yourTurn ? "" : undefined}>
          <Board
            geometry={board.data}
            pieces={viewPieces(state)}
            legalMoves={yourTurn && !state.pending && !offline ? g.legalMoves : []}
            seat={you}
            lastMove={state.pending ? { from: state.pending.from, to: state.pending.to } : state.lastMove}
            checkCells={checkCells(state)}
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
              title={headline}
              aborted={state.aborted}
              draw={state.draw}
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
          {yourTurn && state.firstMove && <FirstMoveHint duel={g.mode === "1v1"} deadline={state.firstMove.at + state.firstMove.ms} />}
          <div className={styles.toast} role="alert">
            {state.error && te(state.error)}
          </div>
        </header>

        <Clocks state={state} game={g} colors={colors} />

        <EventFeed log={state.log} game={g} colors={colors} />
        <Chat entries={state.chat} colors={colors} canWrite={!spectator} error={state.chatError} onSend={chat} />
      </aside>
    </div>
  );
}

// The clocks tick five times a second. They keep the beat to themselves, so that the board, up to
// a few hundred cells, is drawn again only when the position changes.

function Clocks({ state, game, colors }: { state: GameState; game: GameSnapshot; colors: readonly string[] }) {
  const now = useNow(state.clock.running);
  return <SeatList game={game} colors={colors} clock={(seat) => clockFor(state, seat, now)} finished={!!state.results} />;
}

function FirstMoveHint({ duel, deadline }: { duel: boolean; deadline: number }) {
  const t = useTranslations("Game");
  const now = useNow(true);
  return (
    <p className={styles.firstMove}>
      {t(duel ? "firstMoveAbort" : "firstMoveOut", { s: Math.max(0, Math.ceil((deadline - now) / 1000)) })}
    </p>
  );
}

/** The server is not running this game: it ended a while ago (then its replay is there) or never existed. */
function NotRunning({ id }: { id: string }) {
  const t = useTranslations("Replay");
  const tg = useTranslations("Game");
  const router = useRouter();
  const rec = useApi(`/games/${encodeURIComponent(id)}`, GameRecord);
  const over = rec.data?.summary.status === "finished";
  useEffect(() => {
    if (over) router.replace(`/replay/${encodeURIComponent(id)}`);
  }, [over, id, router]);

  if (rec.status === "loading" || over) {
    return (
      <div className={`wrap ${styles.loading}`} aria-busy>
        <p role="status">{tg("loading")}</p>
      </div>
    );
  }
  return <Gone title={t("notFoundTitle")} text={t("notFoundText")} back={{ href: "/live", label: t("toLive") }} />;
}
