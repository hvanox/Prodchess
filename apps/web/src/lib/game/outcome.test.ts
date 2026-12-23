import { describe, expect, it } from "vitest";
import type { GameSnapshot } from "@prod-chess/contracts";
import { verdictFor } from "./outcome";

const game = (mode: GameSnapshot["mode"], n: number, yourSeat: number | null) => ({
  mode,
  yourSeat,
  seats: Array.from({ length: n }, (_, seat) => ({ seat, user: { id: `u${seat}`, username: `p${seat}`, createdAt: "" }, team: null, status: "alive" as const, points: 0, clockMs: 0 })),
});
const places = (...ps: number[]) => ps.map((place, seat) => ({ seat, place, points: 0 }));

describe("verdictFor", () => {
  it("calls a shared first place in 1v1 a draw, not a win", () => {
    expect(verdictFor(game("1v1", 2, 0), places(1, 1), false)).toEqual({ kind: "draw" });
    expect(verdictFor(game("1v1", 2, null), places(1, 1), false)).toEqual({ kind: "draw" });
  });
  it("says win or loss to players and names the winner to spectators", () => {
    expect(verdictFor(game("1v1", 2, 0), places(1, 2), false)).toEqual({ kind: "win" });
    expect(verdictFor(game("1v1", 2, 1), places(1, 2), false)).toEqual({ kind: "loss" });
    expect(verdictFor(game("1v1", 2, null), places(2, 1), false)).toEqual({ kind: "winner", name: "p1" });
  });
  it("names the winning team", () => {
    expect(verdictFor(game("2v2", 4, null), places(2, 1, 2, 1), false)).toEqual({ kind: "team", n: 2 });
    expect(verdictFor(game("2v2", 4, 3), places(2, 1, 2, 1), false)).toEqual({ kind: "win" });
  });
  it("gives a place in free-for-all, and says when nothing was played", () => {
    expect(verdictFor(game("ffa", 3, 2), places(1, 2, 3), false)).toEqual({ kind: "place", n: 3 });
    expect(verdictFor(game("1v1", 2, 0), places(1, 1), true)).toEqual({ kind: "aborted" });
  });
});
