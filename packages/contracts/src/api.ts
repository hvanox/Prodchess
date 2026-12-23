/**
 * REST contract. All paths are under /api/v1. Auth is the HttpOnly cookie `pc_session` (SameSite=Lax).
 * Errors: non-2xx with body ApiError ({ "error": ErrorCode }).
 *
 * POST /auth/register   RegisterRequest  → 201 User (+cookie) | 409 username_taken | 400 invalid_username, weak_password
 * POST /auth/login      LoginRequest     → 200 User (+cookie) | 401 bad_credentials | 429 rate_limited
 * POST /auth/logout                      → 204
 * GET  /me                               → 200 User | 401 unauthorized
 * GET  /users/{username}                 → 200 Profile | 404 user_not_found
 * GET  /users/{username}/games?cursor=   → 200 GamesPage
 * GET  /games/{id}                       → 200 GameRecord | 404 game_not_found
 * GET  /leaderboard?mode=                → 200 Leaderboard
 * GET  /boards/classic                   → 200 BoardGeometry
 * GET  /boards/poly?n=3..8               → 200 BoardGeometry
 * POST /lobbies         CreateLobbyRequest → 201 CreateLobbyResponse
 * GET  /lobbies/{code}                   → 200 LobbyState | 404 lobby_not_found
 * GET  /live                             → 200 LiveGames
 */
import { z } from "zod";
import { CellId, Mode, OutReason, PieceType, TimeControl } from "./board";

export const User = z.strictObject({
  id: z.string().min(1),
  /** 3–20 chars, [a-zA-Z0-9_] */
  username: z.string().regex(/^[a-zA-Z0-9_]{3,20}$/),
  createdAt: z.iso.datetime(),
});
export type User = z.infer<typeof User>;

export const RegisterRequest = z.strictObject({
  username: z.string(),
  /** min 8 chars, else weak_password */
  password: z.string(),
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;
export const LoginRequest = RegisterRequest;
export type LoginRequest = RegisterRequest;

export const Rating = z.strictObject({
  mode: Mode,
  rating: z.number(),
  rd: z.number(),
  games: z.number().int().min(0),
});
export type Rating = z.infer<typeof Rating>;

export const Profile = z.strictObject({
  user: User,
  ratings: z.array(Rating),
  stats: z.strictObject({ played: z.number().int(), won: z.number().int() }),
});
export type Profile = z.infer<typeof Profile>;

export const GameSummary = z.strictObject({
  id: z.string().min(1),
  mode: Mode,
  /** number of seats */
  n: z.number().int().min(2).max(8),
  rated: z.boolean(),
  status: z.enum(["live", "finished"]),
  startedAt: z.iso.datetime(),
  players: z.array(
    z.strictObject({
      seat: z.number().int().min(0).max(7),
      username: z.string(),
      team: z.number().int().nullable(),
      /** final place, null while live */
      place: z.number().int().min(1).nullable(),
    }),
  ),
});
export type GameSummary = z.infer<typeof GameSummary>;

export const GamesPage = z.strictObject({
  items: z.array(GameSummary),
  nextCursor: z.string().nullable(),
});
export type GamesPage = z.infer<typeof GamesPage>;

export const MoveRecord = z.strictObject({
  ply: z.number().int().min(0),
  seat: z.number().int().min(0).max(7),
  from: CellId,
  to: CellId,
  promo: PieceType.optional(),
  /** ms since game start */
  atMs: z.number().int().min(0),
});
export type MoveRecord = z.infer<typeof MoveRecord>;

export const SeatResult = z.strictObject({
  seat: z.number().int().min(0).max(7),
  place: z.number().int().min(1),
  points: z.number().int(),
  ratingDelta: z.number().optional(),
});
export type SeatResult = z.infer<typeof SeatResult>;

/** A chat message as kept for replay. seat is null for spectators. */
export const ChatLine = z.strictObject({
  seat: z.number().int().min(0).max(7).nullable(),
  username: z.string(),
  text: z.string(),
  /** ms since game start */
  atMs: z.number().int().min(0),
});
export type ChatLine = z.infer<typeof ChatLine>;

/** An elimination, mates included: after `ply` moves this seat was out and its army turned grey. */
export const OutRecord = z.strictObject({
  ply: z.number().int().min(0),
  seat: z.number().int().min(0).max(7),
  reason: OutReason,
});
export type OutRecord = z.infer<typeof OutRecord>;

export const GameRecord = z.strictObject({
  summary: GameSummary,
  timeControl: TimeControl,
  moves: z.array(MoveRecord),
  results: z.array(SeatResult).nullable(),
  /** game chat in order, for replay */
  chat: z.array(ChatLine),
  /** eliminations in order */
  outs: z.array(OutRecord),
});
export type GameRecord = z.infer<typeof GameRecord>;

export const Leaderboard = z.strictObject({
  mode: Mode,
  items: z.array(z.strictObject({ rank: z.number().int().min(1), user: User, rating: z.number() })),
});
export type Leaderboard = z.infer<typeof Leaderboard>;

export const CreateLobbyRequest = z.strictObject({
  mode: Mode,
  /** FFA only: 3..8 */
  n: z.number().int().min(3).max(8).optional(),
  timeControl: TimeControl,
  rated: z.boolean(),
});
export type CreateLobbyRequest = z.infer<typeof CreateLobbyRequest>;

export const LobbyCode = z.string().regex(/^[A-Z0-9]{6}$/);

export const CreateLobbyResponse = z.strictObject({ id: z.string().min(1), code: LobbyCode });
export type CreateLobbyResponse = z.infer<typeof CreateLobbyResponse>;

export const LobbyState = z.strictObject({
  id: z.string().min(1),
  code: LobbyCode,
  mode: Mode,
  n: z.number().int().min(2).max(8),
  timeControl: TimeControl,
  rated: z.boolean(),
  hostId: z.string().min(1),
  seats: z.array(
    z.strictObject({
      seat: z.number().int().min(0).max(7),
      user: User.nullable(),
      team: z.number().int().nullable(),
    }),
  ),
});
export type LobbyState = z.infer<typeof LobbyState>;

export const LiveGames = z.strictObject({ items: z.array(GameSummary) });
export type LiveGames = z.infer<typeof LiveGames>;
