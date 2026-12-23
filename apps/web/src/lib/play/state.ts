import type { ErrorCode, LobbyState } from "@prod-chess/contracts";
import type { ServerMessage } from "@prod-chess/contracts";
import type { PlayChoice } from "./options";

/** Request ids, so an error frame is tied to the queue or lobby request and not to a game. */
export const QUEUE_RID = "queue-";
export const LOBBY_RID = "lobby-";

// ---------- queue ----------

export type QueueState =
  | { status: "idle"; error: ErrorCode | null }
  | { status: "searching"; since: number; choice: PlayChoice }
  | { status: "matched"; gameId: string };

export type QueueAction =
  | { type: "join"; choice: PlayChoice; at: number }
  | { type: "leave" }
  | { type: "server"; msg: ServerMessage };

export const initialQueue: QueueState = { status: "idle", error: null };

export function queueReducer(s: QueueState, a: QueueAction): QueueState {
  switch (a.type) {
    case "join":
      return s.status === "matched" ? s : { status: "searching", since: a.at, choice: a.choice };
    case "leave":
      return s.status === "searching" ? initialQueue : s;
    case "server":
      if (s.status !== "searching") return s;
      if (a.msg.t === "queue.matched") return { status: "matched", gameId: a.msg.d.gameId };
      // no rid: the match fell through on the server after it took us out of the queue
      if (a.msg.t === "error" && (!a.msg.rid || a.msg.rid.startsWith(QUEUE_RID))) return { status: "idle", error: a.msg.d.code };
      return s;
  }
}

// ---------- lobby ----------

export type LobbyView = {
  lobby: LobbyState | null;
  /** last refused lobby request; lobby_not_found while lobby is null means there is nothing to show */
  error: ErrorCode | null;
  matched: string | null;
};

export const initialLobby: LobbyView = { lobby: null, error: null, matched: null };

export function lobbyReducer(s: LobbyView, a: { type: "server"; msg: ServerMessage; code: string } | { type: "dismiss" }): LobbyView {
  if (a.type === "dismiss") return { ...s, error: null };
  const m = a.msg;
  if (m.t === "lobby.state") return m.d.code === a.code ? { ...s, lobby: m.d, error: null } : s;
  if (m.t === "queue.matched") return { ...s, matched: m.d.gameId };
  if (m.t === "error" && (!m.rid || m.rid.startsWith(LOBBY_RID))) {
    // gone (everyone left, or it started without us): drop the room, there is nothing to act on any more
    if (m.d.code === "lobby_not_found" && !s.matched) return { ...s, lobby: null, error: m.d.code };
    return { ...s, error: m.d.code };
  }
  return s;
}

export const mySeat = (l: LobbyState, userId: string) => l.seats.find((s) => s.user?.id === userId)?.seat ?? null;
export const isFull = (l: LobbyState) => l.seats.every((s) => s.user);
export const filled = (l: LobbyState) => l.seats.filter((s) => s.user).length;
export const canStart = (l: LobbyState, userId: string) => l.hostId === userId && isFull(l);
