import type { ServerMessage } from "@prod-chess/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { createMockGameSocket } from "./mock-server";
import { createLobby, FIXTURE_LOBBY_CODE, mockMe, resetMockLobbies } from "./mock-lobby-store";

/** Scheduled callbacks run only when flushed, in time order, so each exchange is deterministic. */
function harness() {
  const got: ServerMessage[] = [];
  let clock = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const sock = createMockGameSocket({
    onMessage: (m) => got.push(m),
    botDelayMs: 0,
    now: () => clock,
    schedule: (fn, ms) => void timers.push({ at: clock + ms, fn }),
  });
  /** advance the fake clock, running every timer due on the way */
  const advance = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      clock = next.at;
      next.fn();
    }
    clock = end;
  };
  advance(0);
  return { sock, got, advance };
}

const lobbyStates = (got: ServerMessage[]) => got.flatMap((m) => (m.t === "lobby.state" ? [m.d] : []));

beforeEach(() => resetMockLobbies());

describe("mock queue", () => {
  it("matches after a short wait into the mock game for the mode", () => {
    const { sock, got, advance } = harness();
    sock.send({ t: "queue.join", d: { mode: "ffa", n: 4, timeControl: { initialSec: 180, incrementSec: 5 } } });
    advance(1000);
    expect(got.some((m) => m.t === "queue.matched")).toBe(false);
    advance(3000);
    expect(got.find((m) => m.t === "queue.matched")).toEqual({ t: "queue.matched", d: { gameId: "mock-ffa4" } });
  });

  it("never matches after queue.leave", () => {
    const { sock, got, advance } = harness();
    sock.send({ t: "queue.join", d: { mode: "1v1", timeControl: { initialSec: 180, incrementSec: 5 } } });
    advance(500);
    sock.send({ t: "queue.leave", d: {} });
    advance(10_000);
    expect(got.some((m) => m.t === "queue.matched")).toBe(false);
  });
});

describe("mock lobby", () => {
  it("answers lobby.join with the state and fills seats with bots over time", () => {
    const { code } = createLobby({ mode: "2v2", timeControl: { initialSec: 180, incrementSec: 5 }, rated: false }, mockMe());
    const { sock, got, advance } = harness();
    sock.send({ t: "lobby.join", d: { code } });
    advance(0);
    const first = lobbyStates(got)[0];
    expect(first.code).toBe(code);
    expect(first.seats.filter((s) => s.user)).toHaveLength(1);
    advance(10_000);
    const last = lobbyStates(got).at(-1)!;
    expect(last.seats.every((s) => s.user)).toBe(true);
    expect(last.seats.map((s) => s.team)).toEqual([0, 1, 0, 1]);
  });

  it("moves you to a free seat and refuses a taken one", () => {
    const { code } = createLobby({ mode: "ffa", n: 4, timeControl: { initialSec: 180, incrementSec: 5 }, rated: true }, mockMe());
    const { sock, got, advance } = harness();
    sock.send({ t: "lobby.join", d: { code } });
    advance(0);
    sock.send({ t: "lobby.seat", d: { seat: 3 } });
    advance(0);
    const moved = lobbyStates(got).at(-1)!;
    expect(moved.seats[3].user?.id).toBe("u0");
    expect(moved.seats[0].user).toBeNull();
    advance(10_000);
    sock.send({ t: "lobby.seat", d: { seat: 0 }, rid: "s1" });
    advance(0);
    expect(got.at(-1)).toEqual({ t: "error", d: { code: "lobby_full" }, rid: "s1" });
  });

  it("starts for the host once the lobby is full", () => {
    const { code } = createLobby({ mode: "1v1", timeControl: { initialSec: 60, incrementSec: 0 }, rated: false }, mockMe());
    const { sock, got, advance } = harness();
    sock.send({ t: "lobby.join", d: { code } });
    advance(10_000);
    sock.send({ t: "lobby.start", d: {} });
    advance(0);
    expect(got.at(-1)).toEqual({ t: "queue.matched", d: { gameId: "mock-1v1" } });
  });

  it("seats a guest in the fixture lobby, then its bot host starts it", () => {
    const { sock, got, advance } = harness();
    sock.send({ t: "lobby.join", d: { code: FIXTURE_LOBBY_CODE } });
    advance(0);
    const first = lobbyStates(got)[0];
    expect(first.hostId).not.toBe("u0");
    expect(first.seats.some((s) => s.user?.id === "u0")).toBe(true);
    advance(30_000);
    expect(got.at(-1)).toEqual({ t: "queue.matched", d: { gameId: "mock-4v4" } });
  });

  it("says lobby_not_found for an unknown code", () => {
    const { sock, got, advance } = harness();
    sock.send({ t: "lobby.join", d: { code: "ZZZZZZ" }, rid: "j1" });
    advance(0);
    expect(got.at(-1)).toEqual({ t: "error", d: { code: "lobby_not_found" }, rid: "j1" });
  });
});
