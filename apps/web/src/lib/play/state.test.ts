import { LobbyState, ServerMessage } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import lobbyJson from "@prod-chess/contracts/fixtures/ws/s2c/lobby.state.json";
import matchedJson from "@prod-chess/contracts/fixtures/ws/s2c/queue.matched.json";
import { canStart, initialLobby, initialQueue, lobbyReducer, mySeat, queueReducer, type QueueState } from "./state";

const msg = (j: unknown) => ServerMessage.parse(j);
const choice = { mode: "ffa" as const, n: 8 as const, timeControl: { initialSec: 180, incrementSec: 5 } };
const searching: QueueState = { status: "searching", since: 100, choice };

describe("queueReducer", () => {
  it("searches, then follows queue.matched", () => {
    const s = queueReducer(initialQueue, { type: "join", choice, at: 100 });
    expect(s).toEqual(searching);
    expect(queueReducer(s, { type: "server", msg: msg(matchedJson) })).toEqual({ status: "matched", gameId: "g_ffa8" });
  });
  it("ignores a match it did not ask for, and errors of other requests", () => {
    expect(queueReducer(initialQueue, { type: "server", msg: msg(matchedJson) })).toBe(initialQueue);
    const other = msg({ t: "error", d: { code: "stale_ply" }, rid: "r4" });
    expect(queueReducer(searching, { type: "server", msg: other })).toBe(searching);
  });
  it("stops with the error code when the server refuses the join", () => {
    const refused = msg({ t: "error", d: { code: "rate_limited" }, rid: "queue-1" });
    expect(queueReducer(searching, { type: "server", msg: refused })).toEqual({ status: "idle", error: "rate_limited" });
  });
  it("stops when the match itself fell through: that error carries no rid", () => {
    expect(queueReducer(searching, { type: "server", msg: msg({ t: "error", d: { code: "internal" } }) })).toEqual({ status: "idle", error: "internal" });
  });
  it("leave returns to idle", () => {
    expect(queueReducer(searching, { type: "leave" })).toEqual(initialQueue);
  });
});

describe("lobbyReducer", () => {
  const lobby = LobbyState.parse(lobbyJson.d);
  it("keeps the latest state of its own code only", () => {
    const s = lobbyReducer(initialLobby, { type: "server", msg: msg(lobbyJson), code: lobby.code });
    expect(s.lobby).toEqual(lobby);
    expect(lobbyReducer(initialLobby, { type: "server", msg: msg(lobbyJson), code: "AAAAAA" }).lobby).toBeNull();
  });
  it("records lobby errors and the match", () => {
    const err = lobbyReducer(initialLobby, { type: "server", msg: msg({ t: "error", d: { code: "lobby_full" }, rid: "lobby-2" }), code: lobby.code });
    expect(err.error).toBe("lobby_full");
    expect(lobbyReducer(err, { type: "dismiss" }).error).toBeNull();
    expect(lobbyReducer(initialLobby, { type: "server", msg: msg(matchedJson), code: lobby.code }).matched).toBe("g_ffa8");
  });
  it("empties the room when the server closes the lobby, unless the game has begun", () => {
    const inRoom = lobbyReducer(initialLobby, { type: "server", msg: msg(lobbyJson), code: lobby.code });
    const closed = msg({ t: "error", d: { code: "lobby_not_found" } });
    expect(lobbyReducer(inRoom, { type: "server", msg: closed, code: lobby.code })).toMatchObject({ lobby: null, error: "lobby_not_found" });
    expect(lobbyReducer({ ...inRoom, matched: "g1" }, { type: "server", msg: closed, code: lobby.code }).lobby).not.toBeNull();
  });
  it("lets only the host start, and only when every seat is taken", () => {
    expect(mySeat(lobby, "u2")).toBe(2);
    expect(mySeat(lobby, "u9")).toBeNull();
    expect(canStart(lobby, "u0")).toBe(false);
    const full = { ...lobby, seats: lobby.seats.map((s, i) => ({ ...s, user: s.user ?? { id: `b${i}`, username: `bot_${i}`, createdAt: "2026-12-01T10:00:00Z" } })) };
    expect(canStart(full, "u0")).toBe(true);
    expect(canStart(full, "u1")).toBe(false);
  });
});
