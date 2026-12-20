import type { ServerMessage as IncomingMessage } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { createMockGameSocket } from "./mock-server";

/** Runs scheduled callbacks synchronously in order, so the whole exchange is deterministic. */
function harness(gameId = "mock-1v1") {
  const got: IncomingMessage[] = [];
  const queue: (() => void)[] = [];
  const sock = createMockGameSocket({
    onMessage: (m) => got.push(m),
    botDelayMs: 0,
    now: () => 1000,
    schedule: (fn) => void queue.push(fn),
  });
  const flush = (max = 200) => {
    for (let i = 0; i < max && queue.length; i++) queue.shift()!();
  };
  sock.send({ t: "game.watch", d: { gameId } });
  flush(3);
  return { sock, got, flush };
}

describe("mock game server", () => {
  it("answers game.watch with a full snapshot", () => {
    const { got } = harness();
    const snap = got.find((m) => m.t === "game.snapshot");
    expect(snap?.t === "game.snapshot" && snap.d.pieces).toHaveLength(32);
    expect(snap?.t === "game.snapshot" && snap.d.legalMoves.length).toBeGreaterThan(0);
  });

  it("plays the move, then the bot answers with the next ply", () => {
    const { sock, got, flush } = harness();
    sock.send({ t: "game.move", d: { gameId: "mock-1v1", from: "e2", to: "e4", ply: 0 } });
    flush(3);
    const moved = got.filter((m) => m.t === "game.moved");
    expect(moved.map((m) => m.t === "game.moved" && m.d.ply)).toEqual([1, 2]);
    const last = moved.at(-1)!;
    expect(last.t === "game.moved" && last.d.legalMoves?.length).toBeGreaterThan(0);
  });

  it("rejects stale and illegal moves with contract codes", () => {
    const { sock, got, flush } = harness();
    sock.send({ t: "game.move", d: { gameId: "mock-1v1", from: "e2", to: "e4", ply: 5 } });
    sock.send({ t: "game.move", d: { gameId: "mock-1v1", from: "e2", to: "e5", ply: 0 } });
    flush(3);
    expect(got.filter((m) => m.t === "error").map((m) => m.t === "error" && m.d.code)).toEqual(["stale_ply", "illegal_move"]);
  });

  it("ends the game on resign", () => {
    const { sock, got, flush } = harness("mock-ffa8");
    sock.send({ t: "game.resign", d: { gameId: "mock-ffa8" } });
    flush(3);
    const update = got.find((m) => m.t === "game.update");
    expect(update?.t === "game.update" && update.d.events).toEqual([{ k: "out", seat: 0, reason: "resign", by: null, points: 0 }]);
    expect(update?.t === "game.update" && update.d.ply).toBe(0);
    expect(got.at(-1)?.t).toBe("game.over");
  });

  it("checks move errors in the server's order", () => {
    const { sock, got, flush } = harness("mock-ffa8");
    // wrong ply and not our turn would both apply after the first move: stale_ply wins
    sock.send({ t: "game.move", d: { gameId: "mock-ffa8", from: "s0r2c5", to: "s0r3c5", ply: 0 } });
    flush(1); // deliver our move only; the bot's reply stays queued, so ply is 1 and it is not our turn
    sock.send({ t: "game.move", d: { gameId: "mock-ffa8", from: "s0r3c5", to: "s0r4c5", ply: 0 } });
    sock.send({ t: "game.move", d: { gameId: "mock-ffa8", from: "s0r3c5", to: "s0r4c5", ply: 1 } });
    sock.send({ t: "game.resign", d: { gameId: "mock-ffa8" } });
    sock.send({ t: "game.move", d: { gameId: "mock-ffa8", from: "s0r3c5", to: "s0r4c5", ply: 1 } });
    flush(10);
    const codes = got.filter((m) => m.t === "error").map((m) => m.t === "error" && m.d.code);
    expect(codes).toEqual(["stale_ply", "not_your_turn", "player_out"]);
  });

  it("knows only its demo games", () => {
    const { got } = harness("nope");
    expect(got[0]).toEqual({ t: "error", d: { code: "game_not_found" } });
  });
});
