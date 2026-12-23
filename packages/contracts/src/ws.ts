/**
 * WebSocket contract. One socket per browser tab at /ws (cookie-authenticated).
 * Every frame is a JSON envelope { t, d, rid? }. `rid` is an optional client request id
 * echoed back in `error` so the client can tie a failure to the request that caused it.
 * Unknown `t` or malformed JSON → server replies error{code:"bad_message"} and keeps the socket open.
 */
import { z } from "zod";
import { LobbyState, SeatResult, User } from "./api";
import { CellId, Mode, OutReason, PieceType, TimeControl } from "./board";
import { ErrorCode } from "./errors";

const Seat = z.number().int().min(0).max(7);
const rid = z.string().max(64).optional();

const env = <T extends string, D extends z.ZodType>(t: T, d: D) =>
  z.strictObject({ t: z.literal(t), d, rid });

export const LegalMove = z.strictObject({ from: CellId, to: CellId, promo: PieceType.optional() });
export type LegalMove = z.infer<typeof LegalMove>;

export const Piece = z.strictObject({ cell: CellId, type: PieceType, seat: Seat, dead: z.boolean() });
export type Piece = z.infer<typeof Piece>;

export const SeatState = z.strictObject({
  seat: Seat,
  user: User,
  team: z.number().int().nullable(),
  status: z.enum(["alive", "out"]),
  points: z.number().int(),
  clockMs: z.number().int(),
});
export type SeatState = z.infer<typeof SeatState>;

/** what is left of the first-move window of the seat to move (30 s in all); absent once it has made a move */
const FirstMoveMs = z.number().int().min(0).optional();

export const GameSnapshot = z.strictObject({
  gameId: z.string().min(1),
  mode: Mode,
  n: z.number().int().min(2).max(8),
  timeControl: TimeControl,
  seats: z.array(SeatState),
  pieces: z.array(Piece),
  turnSeat: Seat,
  /** number of moves made so far; a client move must carry the current value */
  ply: z.number().int().min(0),
  round: z.number().int().min(1),
  /** only for the receiver when it is their turn, otherwise empty */
  legalMoves: z.array(LegalMove),
  /** receiver's seat, null for spectators */
  yourSeat: Seat.nullable(),
  firstMoveMs: FirstMoveMs,
});
export type GameSnapshot = z.infer<typeof GameSnapshot>;

export const GameEvent = z.discriminatedUnion("k", [
  z.strictObject({ k: z.literal("check"), seat: Seat, by: z.array(Seat).min(1) }),
  z.strictObject({ k: z.literal("capture"), seat: Seat, victim: Seat, piece: PieceType, points: z.number().int() }),
  z.strictObject({ k: z.literal("out"), seat: Seat, reason: OutReason, by: Seat.nullable(), points: z.number().int() }),
  z.strictObject({ k: z.literal("promote"), seat: Seat, cell: CellId, piece: PieceType }),
]);
export type GameEvent = z.infer<typeof GameEvent>;

// ---- client → server ----
export const QueueJoin = env(
  "queue.join",
  z.strictObject({ mode: Mode, n: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal("any")]).optional(), timeControl: TimeControl }),
);
export const QueueLeave = env("queue.leave", z.strictObject({}));
export const LobbyJoin = env("lobby.join", z.strictObject({ code: z.string() }));
export const LobbySeat = env("lobby.seat", z.strictObject({ seat: Seat, team: z.number().int().optional() }));
export const LobbyStart = env("lobby.start", z.strictObject({}));
export const GameWatch = env("game.watch", z.strictObject({ gameId: z.string() }));
export const GameUnwatch = env("game.unwatch", z.strictObject({ gameId: z.string() }));
export const GameMove = env(
  "game.move",
  z.strictObject({ gameId: z.string(), from: CellId, to: CellId, promo: PieceType.optional(), ply: z.number().int().min(0) }),
);
export const GameResign = env("game.resign", z.strictObject({ gameId: z.string() }));
export const GameChatSend = env("game.chat", z.strictObject({ gameId: z.string(), text: z.string().min(1).max(300) }));
export const Ping = env("ping", z.strictObject({}));

export const ClientMessage = z.discriminatedUnion("t", [
  QueueJoin, QueueLeave, LobbyJoin, LobbySeat, LobbyStart, GameWatch, GameUnwatch, GameMove, GameResign, GameChatSend, Ping,
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

// ---- server → client ----
export const QueueMatched = env("queue.matched", z.strictObject({ gameId: z.string() }));
export const LobbyStateMsg = env("lobby.state", LobbyState);
export const GameSnapshotMsg = env("game.snapshot", GameSnapshot);
export const GameMoved = env(
  "game.moved",
  z.strictObject({
    gameId: z.string(),
    /** ply after this move */
    ply: z.number().int().min(1),
    move: z.strictObject({ seat: Seat, from: CellId, to: CellId, promo: PieceType.optional() }),
    clocksMs: z.array(z.number().int()),
    turnSeat: Seat,
    round: z.number().int().min(1),
    /** present only in the frame sent to the player whose turn it now is */
    legalMoves: z.array(LegalMove).optional(),
    events: z.array(GameEvent),
    firstMoveMs: FirstMoveMs,
  }),
);
/**
 * State change without a move: a player resigned, flagged or timed out after disconnecting.
 * Same fields as game.moved minus `move`; `ply` does not change.
 */
export const GameUpdate = env(
  "game.update",
  z.strictObject({
    gameId: z.string(),
    ply: z.number().int().min(0),
    clocksMs: z.array(z.number().int()),
    turnSeat: Seat,
    round: z.number().int().min(1),
    /** present only in the frame sent to the player whose turn it now is */
    legalMoves: z.array(LegalMove).optional(),
    events: z.array(GameEvent),
    firstMoveMs: FirstMoveMs,
  }),
);
/** Why a 1v1 game was drawn. flag_no_material: time ran out, but the opponent had nothing to mate with. */
export const DrawReason = z.enum([
  "stalemate", "threefold", "fivefold", "fifty_moves", "seventy_five_moves", "insufficient_material", "flag_no_material",
]);
export type DrawReason = z.infer<typeof DrawReason>;

/** Sent once when the game ends, and after the snapshot to anyone who starts watching a finished game. */
export const GameOver = env(
  "game.over",
  z.strictObject({
    gameId: z.string(),
    /** true when a 1v1 game was cancelled because a player never made a first move: unrated, everyone place 1 */
    aborted: z.boolean().optional(),
    /** set only when a 1v1 game was drawn */
    draw: DrawReason.optional(),
    results: z.array(SeatResult),
  }),
);
export const GameChatRecv = env(
  "game.chat",
  z.strictObject({ gameId: z.string(), seat: Seat.nullable(), username: z.string(), text: z.string(), at: z.iso.datetime() }),
);
export const ErrorMsg = env("error", z.strictObject({ code: ErrorCode }));
export const Pong = env("pong", z.strictObject({}));

export const ServerMessage = z.discriminatedUnion("t", [
  QueueMatched, LobbyStateMsg, GameSnapshotMsg, GameMoved, GameUpdate, GameOver, GameChatRecv, ErrorMsg, Pong,
]);
export type ServerMessage = z.infer<typeof ServerMessage>;
