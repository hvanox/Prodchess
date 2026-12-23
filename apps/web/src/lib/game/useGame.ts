"use client";

import { GameRecord, type LegalMove } from "@prod-chess/contracts";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSocket } from "@/lib/ws/useSocket";
import { CHAT_RID, gameReducer, initialGameState } from "./reducer";

let ridSeq = 0;
const rid = (prefix = "r") => `${prefix}${++ridSeq}`;

/** One live game: subscribes on every (re)connect, applies frames, sends moves. */
export function useGame(gameId: string) {
  const [state, dispatch] = useReducer(gameReducer, initialGameState);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  const { status, send } = useSocket({
    onMessage: (msg) => dispatch({ type: "server", msg, at: Date.now() }),
    onOpen: () => send({ t: "game.watch", d: { gameId } }),
    onBeforeClose: (last) => last({ t: "game.unwatch", d: { gameId } }),
  });

  // A missed frame or a stale move: ask for a fresh snapshot.
  useEffect(() => {
    if (!state.needsResync) return;
    send({ t: "game.watch", d: { gameId } });
    dispatch({ type: "resynced" });
  }, [state.needsResync, gameId, send]);

  // The snapshot has the position but not what was said before it: fill that in after every (re)connect.
  const joined = status === "open" && state.game !== null;
  useEffect(() => {
    if (!joined) return;
    const ctrl = new AbortController();
    api(`/games/${encodeURIComponent(gameId)}`, GameRecord, { signal: ctrl.signal })
      .then((r) => {
        const last = r.moves.at(-1);
        dispatch({
          type: "history",
          gameId,
          startedAt: r.summary.startedAt,
          chat: r.chat,
          plies: r.moves.length,
          lastMove: last ? { from: last.from, to: last.to } : null,
        });
      })
      .catch(() => undefined); // the game itself does not depend on it
    return () => ctrl.abort();
  }, [joined, gameId]);

  const move = useCallback(
    (m: LegalMove) => {
      const s = latest.current;
      const g = s.game;
      if (!g || s.pending || s.results || status !== "open") return;
      if (!g.legalMoves.some((x) => x.from === m.from && x.to === m.to && (x.promo ?? null) === (m.promo ?? null))) return;
      dispatch({ type: "move", move: m, at: Date.now() });
      send({ t: "game.move", d: { gameId, from: m.from, to: m.to, ...(m.promo ? { promo: m.promo } : {}), ply: g.ply }, rid: rid() });
    },
    [gameId, send, status],
  );

  const resign = useCallback(() => send({ t: "game.resign", d: { gameId } }), [gameId, send]);
  const chat = useCallback((text: string) => send({ t: "game.chat", d: { gameId, text }, rid: rid(CHAT_RID) }), [gameId, send]);
  const dismissError = useCallback(() => dispatch({ type: "dismissError" }), []);

  return { state, status, move, resign, chat, dismissError };
}

/** Re-render on a steady beat while `active` (clocks). */
export function useNow(active: boolean, everyMs = 200): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [active, everyMs]);
  return now;
}
