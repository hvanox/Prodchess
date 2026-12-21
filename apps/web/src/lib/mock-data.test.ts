import { GameRecord, GamesPage, Leaderboard, LiveGames, Profile } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { gamesPageFor, leaderboardFor, liveGames, MOCK_MISSING_USER, profileFor, recordFor } from "./mock-data";

describe("mock data", () => {
  it("ranks every mode by rating, highest first", () => {
    for (const mode of ["1v1", "2v2", "4v4", "ffa"] as const) {
      const lb = Leaderboard.parse(leaderboardFor(mode));
      expect(lb.items.length).toBeGreaterThanOrEqual(3);
      expect(lb.items.map((r) => r.rating)).toEqual([...lb.items.map((r) => r.rating)].sort((a, b) => b - a));
    }
  });

  it("answers a profile, or nothing for the missing user", () => {
    expect(Profile.parse(profileFor("hqyoto")).ratings).toHaveLength(4);
    expect(profileFor(MOCK_MISSING_USER)).toBeNull();
  });

  it("pages the history and ends with no cursor", () => {
    const first = GamesPage.parse(gamesPageFor("hqyoto", null));
    expect(first.nextCursor).toBe("c_8");
    const second = GamesPage.parse(gamesPageFor("hqyoto", first.nextCursor));
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((g) => g.id)).size).toBe(13);
    expect(first.items.every((g) => g.players.some((p) => p.username === "hqyoto"))).toBe(true);
  });

  it("builds a contract-valid record for every game in the history", () => {
    for (const g of gamesPageFor("brownie", null).items) {
      const rec = GameRecord.parse(recordFor(g.id));
      expect(rec.summary).toEqual(g);
      expect(rec.moves.length).toBeGreaterThan(10);
      expect(rec.results).toHaveLength(g.players.length);
    }
    expect(recordFor("nope")).toBeNull();
  });

  it("lists live games as contract data", () => {
    expect(LiveGames.parse(liveGames()).items.every((g) => g.status === "live")).toBe(true);
  });
});
