/**
 * TEMPORARY until the B7 contract is merged: GameRecord gains `chat: ChatLine[]` there.
 * This reads records both before and after that change; once merged, use GameRecord and ChatLine
 * from @prod-chess/contracts and delete this file.
 */
import { GameRecord } from "@prod-chess/contracts";
import { z } from "zod";

export const ChatLine = z.strictObject({
  seat: z.number().int().min(0).max(7).nullable(),
  username: z.string(),
  text: z.string(),
  /** ms since game start */
  atMs: z.number().int().min(0),
});
export type ChatLine = z.infer<typeof ChatLine>;

export const ReplayRecord = GameRecord.extend({ chat: z.array(ChatLine).default([]) });
export type ReplayRecord = z.infer<typeof ReplayRecord>;

/** Game time shown at a replay position: the moment of the last move made, 0 at the start, open at the end. */
export function timeAt(moves: readonly { atMs: number }[], ply: number): number {
  if (ply >= moves.length) return Number.POSITIVE_INFINITY;
  return ply === 0 ? 0 : moves[ply - 1].atMs;
}
