import { GamesPage, Leaderboard, LiveGames, Profile } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { startingPieces } from "@/components/board/demo";
import { CLASSIC_BOARD, POLY_N8_BOARD } from "./board-fixtures";
import { GameRecord as ReplayRecord } from "@prod-chess/contracts";
import { positionsFor } from "./replay/replay";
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
      const rec = ReplayRecord.parse(recordFor(g.id));
      expect(rec.chat.length).toBeGreaterThan(0);
      expect(rec.summary).toEqual(g);
      expect(rec.moves.length).toBeGreaterThan(10);
      expect(rec.results).toHaveLength(g.players.length);
      if (g.rated) {
        const won = rec.results!.find((x) => x.place === 1)!;
        const last = rec.results!.reduce((a, b) => (b.place > a.place ? b : a));
        expect(won.ratingDelta!).toBeGreaterThan(0);
        expect(last.ratingDelta!).toBeLessThan(0);
      }
    }
    expect(recordFor("nope")).toBeNull();
  });

  it("promotes a classic pawn that reaches the last rank", () => {
    for (const g of gamesPageFor("hqyoto", null).items.filter((x) => x.mode === "1v1")) {
      const rec = recordFor(g.id)!;
      const positions = positionsFor(startingPieces(CLASSIC_BOARD), rec.moves);
      rec.moves.forEach((m, i) => {
        const mover = positions[i].find((p) => p.cell === m.from);
        if (mover?.type === "P" && /^[a-h][18]$/.test(m.to)) expect(m.promo).toBe("Q");
      });
    }
  });

  it("shows captures and a greyed-out army in poly replays", () => {
    const rec = ReplayRecord.parse(recordFor("rec-ffa-8-2-hqyoto"));
    const end = positionsFor(startingPieces(POLY_N8_BOARD), rec.moves).at(-1)!;
    expect(end.length).toBeLessThan(16 * 8);
    expect(end.some((p) => p.dead)).toBe(true);
  });

  it("lists live games as contract data", () => {
    expect(LiveGames.parse(liveGames()).items.every((g) => g.status === "live")).toBe(true);
  });
});
