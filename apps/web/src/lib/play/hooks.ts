"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { useSocket } from "@/lib/ws/useSocket";
import { queuePayload, type PlayChoice } from "./options";
import { initialLobby, initialQueue, LOBBY_RID, lobbyReducer, QUEUE_RID, queueReducer } from "./state";

let seq = 0;
const rid = (prefix: string) => `${prefix}${++seq}`;
const joinMsg = (choice: PlayChoice) => ({ t: "queue.join" as const, d: queuePayload(choice), rid: rid(QUEUE_RID) });

/** Matchmaking queue: join, cancel, follow queue.matched into the game. Re-joins after a reconnect. */
export function useQueue(enabled: boolean) {
  const [state, dispatch] = useReducer(queueReducer, initialQueue);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  const router = useRouter();

  const { status, send } = useSocket(
    {
      onMessage: (msg) => dispatch({ type: "server", msg }),
      // the server forgets the queue with the socket: ask again after every reconnect
      onOpen: () => {
        const s = latest.current;
        if (s.status === "searching") send(joinMsg(s.choice));
      },
      onBeforeClose: (last) => latest.current.status === "searching" && last({ t: "queue.leave", d: {} }),
    },
    enabled,
  );

  useEffect(() => {
    if (state.status === "matched") router.push(`/game/${state.gameId}`);
  }, [state, router]);

  const join = useCallback(
    (choice: PlayChoice) => {
      dispatch({ type: "join", choice, at: Date.now() });
      send(joinMsg(choice));
    },
    [send],
  );
  const leave = useCallback(() => {
    send({ t: "queue.leave", d: {} });
    dispatch({ type: "leave" });
  }, [send]);

  return { state, status, join, leave };
}

/** A private lobby over the socket: lobby.join on every open, live lobby.state, seat and start. */
export function useLobby(code: string, enabled: boolean) {
  const [view, dispatch] = useReducer(lobbyReducer, initialLobby);
  const router = useRouter();

  const { status, send } = useSocket(
    {
      onMessage: (msg) => dispatch({ type: "server", msg, code }),
      onOpen: () => send({ t: "lobby.join", d: { code }, rid: rid(LOBBY_RID) }),
    },
    enabled,
  );

  useEffect(() => {
    if (view.matched) router.replace(`/game/${view.matched}`);
  }, [view.matched, router]);

  const seat = useCallback(
    (s: number, team?: number) => {
      dispatch({ type: "dismiss" });
      send({ t: "lobby.seat", d: { seat: s, ...(team != null ? { team } : {}) }, rid: rid(LOBBY_RID) });
    },
    [send],
  );
  const start = useCallback(() => send({ t: "lobby.start", d: {}, rid: rid(LOBBY_RID) }), [send]);
  const dismiss = useCallback(() => dispatch({ type: "dismiss" }), []);

  return { view, status, seat, start, dismiss };
}
