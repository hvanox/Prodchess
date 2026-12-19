/**
 * Dev-only stand-in for the Go server (NEXT_PUBLIC_API_MOCK=1), built from contract fixtures.
 * Keeps a fake session in sessionStorage so login → header → logout can be clicked through.
 */
import type { z } from "zod";
import user from "@prod-chess/contracts/fixtures/rest/user.json";
import profile from "@prod-chess/contracts/fixtures/rest/profile.json";
import live from "@prod-chess/contracts/fixtures/rest/live.json";
import games from "@prod-chess/contracts/fixtures/rest/games.page.json";
import leaderboard from "@prod-chess/contracts/fixtures/rest/leaderboard.json";
import classic from "@prod-chess/contracts/fixtures/board/classic.json";
import poly4 from "@prod-chess/contracts/fixtures/board/poly.n4.provisional.json";
import poly8 from "@prod-chess/contracts/fixtures/board/poly.n8.provisional.json";
import { ApiFailure, type ApiInit } from "./api";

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
  if (/^\/users\/[^/]+$/.test(p)) return { ...profile, user: asUser(decodeURIComponent(p.split("/")[2])) };
  if (/^\/users\/[^/]+\/games$/.test(p)) return games;
  if (p === "/live") return live;
  if (p === "/leaderboard") return { ...leaderboard, mode: q.get("mode") ?? leaderboard.mode };
  if (p === "/boards/classic") return classic;
  if (p === "/boards/poly") return q.get("n") === "4" ? poly4 : poly8;
  throw new ApiFailure("game_not_found", 404);
}

export async function mockApi(path: string, schema: z.ZodType | null, init: ApiInit): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 220));
  const data = route(path, init);
  return schema ? schema.parse(data) : undefined;
}
