"use client";

import type { ClientMessage, LegalMove } from "@prod-chess/contracts";
import type { ServerMessage as IncomingMessage } from "@prod-chess/contracts";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createGameSocket, defaultSocketUrl, type GameSocket, type SocketStatus } from "@/lib/ws/socket";
import { CHAT_RID, gameReducer, initialGameState } from "./reducer";

let ridSeq = 0;
const rid = (prefix = "r") => `${prefix}${++ridSeq}`;

/** One game over the shared contract: real /ws, or the fixture mock when NEXT_PUBLIC_API_MOCK=1. */
export function useGame(gameId: string) {
  const [state, dispatch] = useReducer(gameReducer, initialGameState);
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const sock = useRef<GameSocket | null>(null);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  useEffect(() => {
    let cancelled = false;
    const opts = {
      onMessage: (msg: IncomingMessage) => dispatch({ type: "server", msg, at: Date.now() }),
      onStatus: setStatus,
      onOpen: () => sock.current?.send({ t: "game.watch", d: { gameId } }),
    };
    if (process.env.NEXT_PUBLIC_API_MOCK === "1") {
      void import("@/lib/ws/mock-server").then(({ createMockGameSocket }) => {
        if (!cancelled) sock.current = createMockGameSocket(opts);
      });
    } else {
      sock.current = createGameSocket({ url: defaultSocketUrl(), ...opts });
    }
    return () => {
      cancelled = true;
      sock.current?.send({ t: "game.unwatch", d: { gameId } });
      sock.current?.close();
      sock.current = null;
    };
  }, [gameId]);

  // A missed frame or a stale move: ask for a fresh snapshot.
  useEffect(() => {
    if (!state.needsResync) return;
    sock.current?.send({ t: "game.watch", d: { gameId } });
    dispatch({ type: "resynced" });
  }, [state.needsResync, gameId]);

  const send = useCallback((m: ClientMessage) => sock.current?.send(m), []);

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
