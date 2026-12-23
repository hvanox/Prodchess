import { z } from "zod";

export const Mode = z.enum(["1v1", "2v2", "4v4", "ffa"]);
export type Mode = z.infer<typeof Mode>;

export const PieceType = z.enum(["K", "Q", "R", "B", "N", "P"]);
export type PieceType = z.infer<typeof PieceType>;

/** no_first_move: the player did not make a first move within the first-move window (30 s) */
export const OutReason = z.enum(["mate", "stalemate", "king_captured", "resign", "flag", "disconnect", "no_first_move"]);
export type OutReason = z.infer<typeof OutReason>;

/**
 * Cell ids:
 * - classic 8×8: algebraic, "a1".."h8"
 * - poly board: "s{sector}r{row}c{col}", sector 0-based, row 1..6 (1 = outer edge), col 1..10, e.g. "s3r1c5"
 * - poly centre zone: "z{index}", 0-based; layout decided in backend milestone B1
 */
export const CellId = z.string().regex(/^([a-h][1-8]|s[0-7]r[1-6]c([1-9]|10)|z\d+)$/);
export type CellId = z.infer<typeof CellId>;

export const Cell = z.strictObject({
  id: CellId,
  polygon: z.array(z.tuple([z.number(), z.number()])).min(3),
  shade: z.enum(["light", "dark", "neutral", "center"]),
  /** sector index for poly boards, null for classic and centre cells */
  sector: z.number().int().min(0).max(7).nullable(),
  /** seat whose starting camp this cell belongs to, or null */
  campOf: z.number().int().min(0).max(7).nullable(),
});
export type Cell = z.infer<typeof Cell>;

export const BoardGeometry = z.strictObject({
  variant: z.enum(["classic", "poly"]),
  n: z.number().int().min(2).max(8),
  viewBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  cells: z.array(Cell).min(1),
});
export type BoardGeometry = z.infer<typeof BoardGeometry>;

export const TimeControl = z.strictObject({
  initialSec: z.number().int().positive(),
  incrementSec: z.number().int().min(0),
});
export type TimeControl = z.infer<typeof TimeControl>;

/** Default time control for multiplayer modes (spec §3.2). */
export const DEFAULT_MULTIPLAYER_TIME_CONTROL: TimeControl = { initialSec: 180, incrementSec: 5 };
/** How long a player may take over their first move; the clock starts after it. */
export const FIRST_MOVE_SEC = 30;
/** FFA round limit (spec §3.2). */
export const FFA_ROUND_LIMIT = 150;
/** Points per captured piece, mate/king capture, stalemate and last survivor (spec §3.2). */
export const POINTS = { P: 1, N: 3, B: 3, R: 5, Q: 9, mate: 20, stalemate: 20, lastSurvivor: 20 } as const;
