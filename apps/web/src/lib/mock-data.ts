/**
 * Dev-only data behind the mock REST layer (NEXT_PUBLIC_API_MOCK=1): leaderboards, profiles, paged game
 * history, replayable game records and live games. Deterministic, so pages look the same on every load.
 */
import type {
  BoardGeometry,
  GameSummary,
  GamesPage,
  Leaderboard,
  LiveGames,
  Mode,
  MoveRecord,
  Piece,
  Profile,
} from "@prod-chess/contracts";
import { demoMoves } from "@/components/board/demo";
import { startingPieces } from "./game/position";
import { CLASSIC_BOARD, POLY_N4_BOARD, POLY_N8_BOARD } from "./board-fixtures";
import type { GameRecord as ReplayRecord } from "@prod-chess/contracts";
import { positionsFor } from "./replay/replay";

export const MOCK_PLAYERS = [
  "hqyoto",
  "misshanya",
  "brownie",
  "shiro",
  "li_qinguao",
  "mihanik",
  "basster1",
  "VAI_PROG",
  "lotti_host",
  "kofya",
  "tiver",
  "nana_k",
] as const;

/** A username the mock profile endpoint answers 404 for. */
export const MOCK_MISSING_USER = "nobody";

const MODES: readonly Mode[] = ["1v1", "2v2", "4v4", "ffa"];
const DAY = 86_400_000;
const EPOCH = Date.parse("2026-12-20T18:00:00Z");

const user = (username: string) => ({
  id: `u${Math.max(0, MOCK_PLAYERS.indexOf(username as (typeof MOCK_PLAYERS)[number]))}`,
  username,
  createdAt: "2026-12-01T10:00:00Z",
});

/** Small seeded generator (mulberry32) so mock games are stable. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export function leaderboardFor(mode: Mode): Leaderboard {
  const shift = MODES.indexOf(mode);
  const order = MOCK_PLAYERS.map((_, i) => MOCK_PLAYERS[(i + shift * 3) % MOCK_PLAYERS.length]);
  return {
    mode,
    items: order.map((name, i) => ({ rank: i + 1, user: user(name), rating: 1840 - i * 37 - shift * 12 - (i * i) % 9 })),
  };
}

export function profileFor(username: string): Profile | null {
  if (username.toLowerCase() === MOCK_MISSING_USER) return null;
  const h = hash(username);
  const ratings = MODES.map((mode) => {
    const row = leaderboardFor(mode).items.find((r) => r.user.username === username);
    const games = (h >> MODES.indexOf(mode)) % 23;
    return { mode, rating: row?.rating ?? 1500, rd: games ? 80 + (h % 60) : 350, games };
  });
  const played = ratings.reduce((n, r) => n + r.games, 0);
  return { user: user(username), ratings, stats: { played, won: Math.round(played * (0.3 + (h % 30) / 100)) } };
}

const seatsOf = (mode: Mode, n: number) => (mode === "1v1" ? 2 : mode === "2v2" ? 4 : mode === "4v4" ? 8 : n);
const geometryFor = (mode: Mode, n: number): BoardGeometry =>
  mode === "1v1" ? CLASSIC_BOARD : seatsOf(mode, n) === 4 ? POLY_N4_BOARD : POLY_N8_BOARD;

/** Game ids are `rec-<mode>-<n>-<i>-<username>` so a record can be rebuilt from the id alone. */
function summary(username: string, i: number): GameSummary {
  const mode = MODES[(i + hash(username)) % MODES.length];
  const n = seatsOf(mode, i % 3 === 0 ? 4 : 8);
  const r = rng(hash(username) + i);
  const others = MOCK_PLAYERS.filter((p) => p !== username);
  const names = [username, ...others.slice(i % 4, i % 4 + n - 1)];
  const places = names.map((_, k) => k + 1).sort(() => r() - 0.5);
  const team = (seat: number) => (mode === "2v2" || mode === "4v4" ? seat % 2 : null);
  // Teams share a place: the winning side is 1, the other 2.
  const place = (seat: number) => (team(seat) == null ? places[seat] : team(seat) === places[0] % 2 ? 1 : 2);
  return {
    id: `rec-${mode}-${n}-${i}-${username}`,
    mode,
    n,
    rated: i % 5 !== 4,
    status: "finished",
    startedAt: new Date(EPOCH - i * DAY * 0.6 - (hash(username) % 5) * 3_600_000).toISOString(),
    players: names.map((name, seat) => ({ seat, username: name, team: team(seat), place: place(seat) })),
  };
}

const PAGE = 8;
const TOTAL = 13;

export function gamesPageFor(username: string, cursor: string | null): GamesPage {
  const from = cursor ? Number(cursor.replace("c_", "")) : 0;
  const to = Math.min(TOTAL, from + PAGE);
  const items = Array.from({ length: Math.max(0, to - from) }, (_, k) => summary(username, from + k));
  return { items, nextCursor: to < TOTAL ? `c_${to}` : null };
}

const CHATTER = ["gl hf", "ого, вилка", "смотри на ферзя", "кто-нибудь видел слона?", "gg wp"];

export function recordFor(id: string): ReplayRecord | null {
  const m = /^rec-(1v1|2v2|4v4|ffa)-(\d)-(\d+)-(.+)$/.exec(id);
  if (!m) return null;
  const s = summary(m[4], Number(m[3]));
  const g = geometryFor(s.mode, s.n);
  const r = rng(hash(id));
  const moves: MoveRecord[] = [];
  let pieces: Piece[] = startingPieces(g);
  const seats = s.players.length;
  for (let ply = 0, guard = 0; moves.length < 36 && guard < 200; guard++) {
    const seat = ply % seats;
    ply++;
    if (!pieces.some((p) => p.seat === seat && !p.dead)) continue; // an army that is out does not move
    // Prefer a capture now and then so replays show pieces leaving the board.
    let legal = demoMoves(g, pieces, seat).filter((mv) => pieces.find((p) => p.cell === mv.to)?.type !== "K");
    // The poly demo only pushes pawns, so stage the rest: a piece takes an enemy piece every few moves,
    // and the last-placed seat loses its king late in the game (its army then greys out).
    if (g.variant !== "classic" && moves.length >= 6 && moves.length % 5 === 0) {
      const enemy = (q: Piece) => q.seat !== seat && !q.dead && (s.players[q.seat]?.team == null || s.players[q.seat].team !== s.players[seat].team);
      const hunter = pieces.find((q) => q.seat === seat && !q.dead && q.type !== "P" && q.type !== "K");
      const last = s.players.reduce((a, b) => ((b.place ?? 0) > (a.place ?? 0) ? b : a));
      const king = moves.length === 30 ? pieces.find((q) => q.type === "K" && q.seat === last.seat && enemy(q)) : undefined;
      const prey = king ?? pieces.filter((q) => enemy(q) && q.type !== "K")[Math.floor(r() * 16)];
      if (hunter && prey) legal = [{ from: hunter.cell, to: prey.cell }];
    }
    if (!legal.length) continue;
    const caps = legal.filter((mv) => pieces.some((p) => p.cell === mv.to));
    const pick = caps.length && r() < 0.5 ? caps[Math.floor(r() * caps.length)] : legal[Math.floor(r() * legal.length)];
    const pawn = pieces.find((p) => p.cell === pick.from)?.type === "P";
    const promo = pawn && /^[a-h][18]$/.test(pick.to) ? ("Q" as const) : undefined;
    const rec: MoveRecord = {
      ply: moves.length,
      seat,
      from: pick.from,
      to: pick.to,
      atMs: moves.length * 2400 + Math.floor(r() * 2000),
      ...(promo ? { promo } : {}),
    };
    moves.push(rec);
    pieces = positionsFor(pieces, [rec])[1];
  }
  // Winners gain, losers lose: centred on the middle place (teams have places 1 and 2 only).
  const mid = (Math.max(...s.players.map((p) => p.place ?? 1)) + 1) / 2;
  const results = s.players.map((p) => ({
    seat: p.seat,
    place: p.place ?? p.seat + 1,
    points: s.mode === "1v1" ? 0 : Math.max(0, 30 - (p.place ?? 1) * 4 + (p.seat % 3)),
    ...(s.rated ? { ratingDelta: Math.round((mid - (p.place ?? 1)) * 18) } : {}),
  }));
  // A few lines from players and one from a spectator, spread over the game; the last after the final move.
  const end = moves.at(-1)?.atMs ?? 0;
  const chat = CHATTER.map((text, k) => {
    const seat = k === 3 ? null : s.players[(k * 3) % seats].seat;
    return {
      seat,
      username: seat == null ? "lotti_fan" : s.players[seat].username,
      text,
      atMs: k === CHATTER.length - 1 ? end + 1500 : Math.round((end * (k + 0.5)) / CHATTER.length),
    };
  });
  return { summary: s, timeControl: { initialSec: 180, incrementSec: 5 }, moves, results, chat, outs: [] };
}

/** Live games point at the mock spectator tables, so "watch" opens a running board. */
export function liveGames(): LiveGames {
  const started = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const seat = (names: readonly string[], teams: boolean) =>
    names.map((username, s) => ({ seat: s, username, team: teams ? s % 2 : null, place: null }));
  return {
    items: [
      { id: "mock-watch-ffa8", mode: "ffa", n: 8, rated: true, status: "live", startedAt: started(4), players: seat(MOCK_PLAYERS.slice(0, 8), false) },
      { id: "mock-watch-2v2", mode: "2v2", n: 4, rated: true, status: "live", startedAt: started(9), players: seat(MOCK_PLAYERS.slice(0, 4), true) },
      { id: "mock-watch", mode: "1v1", n: 2, rated: false, status: "live", startedAt: started(2), players: seat(MOCK_PLAYERS.slice(0, 2), false) },
    ],
  };
}
