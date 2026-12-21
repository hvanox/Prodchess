import type { GameSummary } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { outcomeFor, winRate } from "./records";

const game = (mode: GameSummary["mode"], places: (number | null)[], team = false): GameSummary => ({
  id: "g",
  mode,
  n: places.length,
  rated: true,
  status: "finished",
  startedAt: "2026-12-20T18:00:00Z",
  players: places.map((place, seat) => ({ seat, username: `p${seat}`, team: team ? seat % 2 : null, place })),
});

describe("outcomeFor", () => {
  it("reads 1v1 and team games as win, loss or draw", () => {
    expect(outcomeFor(game("1v1", [1, 2]), "p0")).toEqual({ kind: "win" });
    expect(outcomeFor(game("1v1", [1, 2]), "p1")).toEqual({ kind: "loss" });
    expect(outcomeFor(game("1v1", [1, 1]), "p1")).toEqual({ kind: "draw" });
    expect(outcomeFor(game("2v2", [2, 1, 2, 1], true), "p1")).toEqual({ kind: "win" });
  });
  it("reads FFA as a place out of the table", () => {
    expect(outcomeFor(game("ffa", [3, 1, 2, 4, 5, 6]), "p0")).toEqual({ kind: "place", place: 3, of: 6 });
  });
  it("has nothing for a live game or a stranger", () => {
    expect(outcomeFor(game("ffa", [null, null, null]), "p0")).toBeNull();
    expect(outcomeFor(game("1v1", [1, 2]), "zz")).toBeNull();
  });
});

describe("winRate", () => {
  it("rounds to whole percent and has none without games", () => {
    expect(winRate({ played: 12, won: 5 })).toBe(42);
    expect(winRate({ played: 0, won: 0 })).toBeNull();
  });
});
