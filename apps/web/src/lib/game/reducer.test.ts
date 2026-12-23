import { ServerMessage as IncomingMessage } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import snapshotJson from "@prod-chess/contracts/fixtures/ws/s2c/game.snapshot.ffa8.json";
import movedJson from "@prod-chess/contracts/fixtures/ws/s2c/game.moved.json";
import overJson from "@prod-chess/contracts/fixtures/ws/s2c/game.over.json";
import chatJson from "@prod-chess/contracts/fixtures/ws/s2c/game.chat.json";
import staleJson from "@prod-chess/contracts/fixtures/ws/s2c/error.stale_ply.json";
import notTurnJson from "@prod-chess/contracts/fixtures/ws/s2c/error.not_your_turn.json";
import { checkCells, clockFor, gameReducer, initialGameState, viewPieces, type GameState } from "./reducer";

const msg = (j: unknown) => IncomingMessage.parse(j);
const snap = msg(snapshotJson);
const moved = msg(movedJson);

function afterSnapshot(at = 1000): GameState {
  return gameReducer(initialGameState, { type: "server", msg: snap, at });
}

describe("gameReducer", () => {
  it("loads a snapshot", () => {
    const s = afterSnapshot();
    expect(s.game?.ply).toBe(41);
    expect(s.game?.turnSeat).toBe(0);
    expect(s.clock.ms).toEqual(snap.t === "game.snapshot" ? snap.d.seats.map((x) => x.clockMs) : []);
    expect(s.needsResync).toBe(false);
  });

  it("applies the next move with clocks, turn, legal moves and events", () => {
    const s = gameReducer(afterSnapshot(), { type: "server", msg: moved, at: 2000 });
    const g = s.game!;
    expect(g.ply).toBe(42);
    expect(g.turnSeat).toBe(1);
    expect(g.round).toBe(6);
    expect(g.pieces.find((p) => p.cell === "s0r4c5")?.type).toBe("P");
    expect(g.pieces.find((p) => p.cell === "s0r3c5")).toBeUndefined();
    expect(s.clock).toMatchObject({ ms: [176000, 176000, 172000, 168000, 164000, 160000, 156000, 152000], at: 2000 });
    expect(g.legalMoves).toEqual([{ from: "s1r4c4", to: "s1r5c4" }]);
    expect(s.log.map((e) => e.event.k)).toEqual(["check", "capture", "out", "out", "promote"]);
  });

  it("scores captures and mates, and greys out eliminated seats", () => {
    const s = gameReducer(afterSnapshot(), { type: "server", msg: moved, at: 2000 });
    const g = s.game!;
    // seat 0: +3 capture, +20 mate on seat 5
    expect(g.seats[0].points).toBe(23);
    expect(g.seats[7].status).toBe("out");
    expect(g.seats[5].status).toBe("out");
    expect(g.pieces.filter((p) => p.seat === 5).every((p) => p.dead)).toBe(true);
    expect(g.pieces.some((p) => p.seat === 5 && p.type === "K")).toBe(false);
  });

  it("asks for a resync when a move frame is missing", () => {
    const skipped = msg({ ...movedJson, d: { ...movedJson.d, ply: 45 } });
    const s = gameReducer(afterSnapshot(), { type: "server", msg: skipped, at: 2000 });
    expect(s.needsResync).toBe(true);
    expect(s.game?.ply).toBe(41);
    expect(gameReducer(s, { type: "resynced" }).needsResync).toBe(false);
  });

  it("keeps one optimistic move pending and blocks a second one", () => {
    let s = afterSnapshot();
    s = gameReducer(s, { type: "move", move: { from: "s0r3c5", to: "s0r4c5" }, at: 1500 });
    expect(s.pending).toEqual({ from: "s0r3c5", to: "s0r4c5", ply: 41 });
    expect(viewPieces(s).some((p) => p.cell === "s0r4c5")).toBe(true);
    const again = gameReducer(s, { type: "move", move: { from: "s0r1c6", to: "s0r1c7" }, at: 1600 });
    expect(again.pending?.from).toBe("s0r3c5");
    // the confirming frame clears it
    expect(gameReducer(s, { type: "server", msg: moved, at: 2000 }).pending).toBeNull();
  });

  it("rejects moves that are not in legalMoves", () => {
    const s = gameReducer(afterSnapshot(), { type: "move", move: { from: "s0r3c5", to: "z0" }, at: 1500 });
    expect(s.pending).toBeNull();
  });

  it("rolls back on a server error and resyncs on stale_ply", () => {
    let s = gameReducer(afterSnapshot(), { type: "move", move: { from: "s0r3c5", to: "s0r4c5" }, at: 1500 });
    const stale = gameReducer(s, { type: "server", msg: msg(staleJson), at: 1600 });
    expect(stale.pending).toBeNull();
    expect(stale.error).toBe("stale_ply");
    expect(stale.needsResync).toBe(true);
    s = gameReducer(s, { type: "server", msg: msg(notTurnJson), at: 1600 });
    expect(s.pending).toBeNull();
    expect(s.error).toBe("not_your_turn");
    // the offered moves were stale: fetch the real position
    expect(s.needsResync).toBe(true);
    expect(gameReducer(s, { type: "dismissError" }).error).toBeNull();
  });

  it("keeps a failed chat send out of the game: no toast, pending move kept, no resync", () => {
    const pendingMove = gameReducer(afterSnapshot(), {
      type: "move",
      move: (snap.t === "game.snapshot" ? snap.d.legalMoves[0] : null)!,
      at: 1500,
    });
    const s = gameReducer(pendingMove, {
      type: "server",
      msg: msg({ t: "error", d: { code: "bad_message" }, rid: "chat-3" }),
      at: 1600,
    });
    expect(s.chatError).toBe("bad_message");
    expect(s.error).toBeNull();
    expect(s.pending).toEqual(pendingMove.pending);
    expect(s.needsResync).toBe(false);
  });

  it("marks an aborted game (nobody made a first move) apart from a normal result", () => {
    const aborted = IncomingMessage.parse({
      t: "game.over",
      d: { gameId: "g_ffa8", aborted: true, results: [{ seat: 0, place: 1, points: 0 }, { seat: 1, place: 1, points: 0 }] },
    });
    const s = gameReducer(afterSnapshot(), { type: "server", msg: aborted, at: 2000 });
    expect(s.aborted).toBe(true);
    expect(s.results).toHaveLength(2);
    expect(gameReducer(afterSnapshot(), { type: "server", msg: msg(overJson), at: 2000 }).aborted).toBe(false);
  });

  it("stores results and chat", () => {
    let s = gameReducer(afterSnapshot(), { type: "server", msg: msg(overJson), at: 3000 });
    expect(s.results?.[0]).toEqual({ seat: 0, place: 1, points: 60, ratingDelta: 12 });
    s = gameReducer(s, { type: "server", msg: msg(chatJson), at: 3100 });
    expect(s.chat.at(-1)?.text).toBe("gg");
  });

  it("ignores frames for another game", () => {
    const other = msg({ ...movedJson, d: { ...movedJson.d, gameId: "other" } });
    expect(gameReducer(afterSnapshot(), { type: "server", msg: other, at: 2000 }).game?.ply).toBe(41);
  });
});

describe("game.update", () => {
  // Same shape as fixtures/ws/s2c/game.update.json in the backend branch (arrives with the B5 merge).
  const update = (ply: number) =>
    msg({
      t: "game.update",
      d: {
        gameId: "g_ffa8",
        ply,
        turnSeat: 3,
        round: 6,
        clocksMs: [176000, 176000, 0, 168000, 164000, 160000, 156000, 152000],
        legalMoves: [{ from: "s3r2c5", to: "s3r3c5" }],
        events: [{ k: "out", seat: 2, reason: "flag", by: null, points: 0 }],
      },
    });

  it("eliminates a seat without a move: same ply, new turn and clocks", () => {
    const s = gameReducer(afterSnapshot(), { type: "server", msg: update(41), at: 2000 });
    const g = s.game!;
    expect(g.ply).toBe(41);
    expect(g.turnSeat).toBe(3);
    expect(g.seats[2].status).toBe("out");
    expect(s.clock.ms[2]).toBe(0);
    expect(g.legalMoves).toEqual([{ from: "s3r2c5", to: "s3r3c5" }]);
    expect(s.log.at(-1)?.event).toMatchObject({ k: "out", reason: "flag" });
  });

  it("resyncs when the update is ahead of the local ply", () => {
    expect(gameReducer(afterSnapshot(), { type: "server", msg: update(43), at: 2000 }).needsResync).toBe(true);
  });

  it("drops an optimistic move once the turn has moved on", () => {
    let s = gameReducer(afterSnapshot(), { type: "move", move: { from: "s0r3c5", to: "s0r4c5" }, at: 1500 });
    s = gameReducer(s, { type: "server", msg: update(41), at: 2000 });
    expect(s.pending).toBeNull();
  });
});

describe("clockFor", () => {
  it("runs only the side to move and never goes negative", () => {
    const s = afterSnapshot(1000);
    expect(clockFor(s, 0, 4000)).toBe(177000);
    expect(clockFor(s, 1, 4000)).toBe(176000);
    expect(clockFor(s, 0, 1_000_000)).toBe(0);
  });
  it("does not run a clock before that seat's first move", () => {
    const first = snap.t === "game.snapshot" ? { ...snap, d: { ...snap.d, firstMoveMs: 30_000 } } : snap;
    const s = gameReducer(initialGameState, { type: "server", msg: first, at: 1000 });
    expect(clockFor(s, 0, 9000)).toBe(s.clock.ms[0]);
  });
  it("stops after the game is over", () => {
    const s = gameReducer(afterSnapshot(1000), { type: "server", msg: msg(overJson), at: 2000 });
    expect(clockFor(s, 0, 9000)).toBe(179000);
  });
});

describe("what the server leaves to the client", () => {
  type Frame = Extract<IncomingMessage, { t: "game.moved" }>["d"];
  const base = snap.t === "game.snapshot" ? snap.d : null!;
  const duel = (cells: [string, string, number][], yourSeat: number | null = null) =>
    gameReducer(initialGameState, {
      type: "server",
      at: 0,
      msg: msg({
        t: "game.snapshot",
        d: {
          ...base, gameId: "g1", mode: "1v1", n: 2, ply: 10, turnSeat: 0, legalMoves: [], yourSeat,
          seats: base.seats.slice(0, 2).map((s) => ({ ...s, team: null, status: "alive" })),
          pieces: cells.map(([cell, type, seat]) => ({ cell, type, seat, dead: false })),
        },
      }),
    });
  const play = (s: GameState, from: string, to: string, events: Frame["events"] = []) =>
    gameReducer(s, {
      type: "server",
      at: 1,
      msg: msg({ t: "game.moved", d: { gameId: "g1", ply: s.game!.ply + 1, move: { seat: 0, from, to }, clocksMs: [1, 1], turnSeat: 1, round: 6, events } }),
    });
  const cells = (s: GameState) => viewPieces(s).map((p) => p.type + p.cell).sort();

  it("brings the rook along in castling, for the mover's own view and for the others", () => {
    const start = duel([["e1", "K", 0], ["h1", "R", 0], ["e8", "K", 1]], 0);
    const offered: GameState = { ...start, game: { ...start.game!, legalMoves: [{ from: "e1", to: "g1" }] } };
    expect(cells(gameReducer(offered, { type: "move", move: { from: "e1", to: "g1" }, at: 0 }))).toEqual(["Ke8", "Kg1", "Rf1"]);
    expect(cells(play(start, "e1", "g1"))).toEqual(["Ke8", "Kg1", "Rf1"]);
  });
  it("removes the pawn taken en passant", () => {
    expect(cells(play(duel([["e5", "P", 0], ["d5", "P", 1]]), "e5", "d6"))).toEqual(["Pd6"]);
  });
  it("marks a king in check, and clears it with the next move", () => {
    const checked = play(duel([["d1", "Q", 0], ["e8", "K", 1]]), "d1", "e2", [{ k: "check", seat: 1, by: [0] }]);
    expect(checkCells(checked)).toEqual(["e8"]);
    expect(checkCells(play(checked, "e2", "d2"))).toEqual([]);
  });
  it("keeps a mated classic king on the board, still marked", () => {
    const mated = play(duel([["d1", "Q", 0], ["e8", "K", 1]]), "d1", "e7", [{ k: "out", seat: 1, reason: "mate", by: 0, points: 0 }]);
    expect(cells(mated)).toEqual(["Ke8", "Qe7"]);
    expect(checkCells(mated)).toEqual(["e8"]);
  });
  it("lifts a check when the player giving it leaves", () => {
    const s = gameReducer(afterSnapshot(), { type: "server", msg: moved, at: 2000 });
    expect(s.checks).toEqual([{ seat: 3, by: [0, 6] }]);
    const left = (state: GameState, seat: number) =>
      gameReducer(state, {
        type: "server", at: 3,
        msg: msg({ t: "game.update", d: { gameId: "g_ffa8", ply: 42, turnSeat: 1, round: 6, clocksMs: Array(8).fill(1), events: [{ k: "out", seat, reason: "resign", by: null, points: 0 }] } }),
      });
    expect(left(s, 6).checks).toEqual([{ seat: 3, by: [0] }]);
    expect(left(left(s, 6), 0).checks).toEqual([]);
  });
  it("fills in earlier chat and the last move after a reload, without doubling live lines", () => {
    let s = duel([["e4", "P", 0]]);
    s = gameReducer(s, { type: "server", at: 1, msg: msg({ t: "game.chat", d: { gameId: "g1", seat: 0, username: "a", text: "hi", at: "2026-12-20T18:00:05.000Z" } }) });
    s = gameReducer(s, {
      type: "history", gameId: "g1", startedAt: "2026-12-20T18:00:00.000Z", plies: 10, lastMove: { from: "e2", to: "e4" },
      chat: [{ seat: 1, username: "b", text: "gl", atMs: 1000 }, { seat: 0, username: "a", text: "hi", atMs: 5001 }],
    });
    expect(s.chat.map((c) => c.text)).toEqual(["gl", "hi"]);
    expect(s.lastMove).toEqual({ from: "e2", to: "e4" });
  });
  it("knows a draw and its reason, and a game the server no longer runs", () => {
    const drawn = gameReducer(duel([]), { type: "server", at: 1, msg: msg({ t: "game.over", d: { gameId: "g1", draw: "stalemate", results: [] } }) });
    expect(drawn.draw).toBe("stalemate");
    const gone = gameReducer(initialGameState, { type: "server", at: 1, msg: msg({ t: "error", d: { code: "game_not_found" } }) });
    expect(gameReducer(gone, { type: "dismissError" }).missing).toBe(true);
  });
});
