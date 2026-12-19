import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  ApiError, BoardGeometry, ClientMessage, CreateLobbyRequest, CreateLobbyResponse, ERROR_CODES, GameRecord,
  GamesPage, Leaderboard, LiveGames, LobbyState, Profile, RegisterRequest, ServerMessage, User,
} from "../src";

const dir = join(import.meta.dirname, "..", "fixtures");
const load = (p: string): unknown => JSON.parse(readFileSync(join(dir, p), "utf8"));
const files = (sub: string) => readdirSync(join(dir, sub)).filter((f) => f.endsWith(".json"));

const rest: Record<string, z.ZodType> = {
  "user.json": User,
  "register.request.json": RegisterRequest,
  "profile.json": Profile,
  "games.page.json": GamesPage,
  "game.record.json": GameRecord,
  "leaderboard.json": Leaderboard,
  "lobby.create.request.json": CreateLobbyRequest,
  "lobby.create.response.json": CreateLobbyResponse,
  "lobby.state.json": LobbyState,
  "live.json": LiveGames,
  "error.username_taken.json": ApiError,
};

describe("REST fixtures", () => {
  it("every fixture has a schema", () => {
    expect(files("rest").sort()).toEqual(Object.keys(rest).sort());
  });
  for (const [file, schema] of Object.entries(rest)) {
    it(file, () => expect(schema.safeParse(load(`rest/${file}`)).error).toBeUndefined());
  }
});

describe("WS fixtures", () => {
  for (const file of files("ws/c2s")) {
    it(`c2s/${file}`, () => {
      const msg = load(`ws/c2s/${file}`) as { t: string };
      expect(ClientMessage.safeParse(msg).error).toBeUndefined();
      expect(file.startsWith(msg.t)).toBe(true);
    });
  }
  for (const file of files("ws/s2c")) {
    it(`s2c/${file}`, () => {
      const msg = load(`ws/s2c/${file}`) as { t: string };
      expect(ServerMessage.safeParse(msg).error).toBeUndefined();
      expect(file.startsWith(msg.t)).toBe(true);
    });
  }
  it("rejects unknown message types and extra fields", () => {
    expect(ClientMessage.safeParse({ t: "nope", d: {} }).success).toBe(false);
    expect(ClientMessage.safeParse({ t: "ping", d: {}, extra: 1 }).success).toBe(false);
  });
});

describe("board fixtures", () => {
  for (const file of files("board")) {
    it(file, () => {
      const g = BoardGeometry.parse(load(`board/${file}`));
      expect(new Set(g.cells.map((c) => c.id)).size).toBe(g.cells.length);
    });
  }
  it("classic board has 64 cells", () => {
    expect(BoardGeometry.parse(load("board/classic.json")).cells).toHaveLength(64);
  });
  it("poly N=8 sector is 10×6 with an 8-cell camp and 2 neutral cells between neighbours", () => {
    const g = BoardGeometry.parse(load("board/poly.n8.provisional.json"));
    const s0 = g.cells.filter((c) => c.sector === 0);
    expect(s0).toHaveLength(60);
    expect(s0.filter((c) => c.campOf === 0)).toHaveLength(16);
    expect(g.cells.filter((c) => c.shade === "neutral")).toHaveLength(8 * 4);
  });
});

describe("error codes", () => {
  it("are unique", () => expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length));
});
