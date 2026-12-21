/**
 * Dev-only stand-in for the Go server (NEXT_PUBLIC_API_MOCK=1), built from contract fixtures.
 * Keeps a fake session in sessionStorage so login → header → logout can be clicked through.
 */
import type { z } from "zod";
import user from "@prod-chess/contracts/fixtures/rest/user.json";
import { CLASSIC_BOARD as classic, POLY_N4_BOARD as poly4, POLY_N8_BOARD as poly8 } from "./board-fixtures";
import { ApiFailure, type ApiInit } from "./api";
import { CreateLobbyRequest } from "@prod-chess/contracts";
import { createLobby, getLobby } from "./ws/mock-lobby-store";
import { gamesPageFor, leaderboardFor, liveGames, profileFor, recordFor } from "./mock-data";
import { Mode } from "@prod-chess/contracts";

const KEY = "pc_mock_user";
const TAKEN = new Set(["hqyoto", "misshanya", "brownie", "shiro"]);

const session = {
  get: (): string | null => (typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(KEY)),
  set: (name: string | null) => {
    if (typeof sessionStorage === "undefined") return;
    if (name) sessionStorage.setItem(KEY, name);
    else sessionStorage.removeItem(KEY);
  },
};

const asUser = (username: string) => ({ ...user, username });

function auth(kind: "register" | "login", body: unknown) {
  const { username = "", password = "" } = (body ?? {}) as { username?: string; password?: string };
  if (kind === "register") {
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw new ApiFailure("invalid_username", 400);
    if (password.length < 8) throw new ApiFailure("weak_password", 400);
    if (TAKEN.has(username.toLowerCase())) throw new ApiFailure("username_taken", 409);
  } else if (password.length < 8 || !username) {
    throw new ApiFailure("bad_credentials", 401);
  }
  session.set(username);
  return asUser(username);
}

function route(path: string, init: ApiInit): unknown {
  const [p, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  if (p === "/auth/register") return auth("register", init.body);
  if (p === "/auth/login") return auth("login", init.body);
  if (p === "/auth/logout") return session.set(null);
  if (p === "/me") {
    const name = session.get();
    if (!name) throw new ApiFailure("unauthorized", 401);
    return asUser(name);
  }
  if (/^\/users\/[^/]+$/.test(p)) {
    const found = profileFor(decodeURIComponent(p.split("/")[2]));
    if (!found) throw new ApiFailure("user_not_found", 404);
    return found;
  }
  if (/^\/users\/[^/]+\/games$/.test(p)) return gamesPageFor(decodeURIComponent(p.split("/")[2]), q.get("cursor"));
  if (/^\/games\/[^/]+$/.test(p)) {
    const rec = recordFor(decodeURIComponent(p.split("/")[2]));
    if (!rec) throw new ApiFailure("game_not_found", 404);
    return rec;
  }
  if (p === "/live") return liveGames();
  if (p === "/leaderboard") return leaderboardFor(Mode.safeParse(q.get("mode")).data ?? "ffa");
  if (p === "/boards/classic") return classic;
  if (p === "/lobbies" && init.method === "POST") {
    const name = session.get();
    if (!name) throw new ApiFailure("unauthorized", 401);
    const req = CreateLobbyRequest.safeParse(init.body);
    if (!req.success) throw new ApiFailure("bad_message", 400);
    return createLobby(req.data, asUser(name));
  }
  if (/^\/lobbies\/[^/]+$/.test(p)) {
    const l = getLobby(decodeURIComponent(p.split("/")[2]));
    if (!l) throw new ApiFailure("lobby_not_found", 404);
    return l;
  }
  if (p === "/boards/poly") return q.get("n") === "4" ? poly4 : poly8;
  throw new ApiFailure("game_not_found", 404);
}

export async function mockApi(path: string, schema: z.ZodType | null, init: ApiInit): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 220));
  const data = route(path, init);
  return schema ? schema.parse(data) : undefined;
}
