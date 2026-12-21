/**
 * TEMPORARY until the B6 contract is merged: game.over may carry `aborted: true` (a 1v1 cancelled because
 * a player never made a first move). The shared strict schema would drop such a frame, so the client reads
 * the B6 shape here. After the merge, delete this file and import ServerMessage from @prod-chess/contracts.
 */
import { SeatResult, ServerMessage } from "@prod-chess/contracts";
import { z } from "zod";

const GameOverB6 = z.strictObject({
  t: z.literal("game.over"),
  d: z.strictObject({ gameId: z.string(), aborted: z.boolean().optional(), results: z.array(SeatResult) }),
  rid: z.string().max(64).optional(),
});

export const IncomingMessage = z.union([ServerMessage, GameOverB6]);
export type IncomingMessage = z.infer<typeof IncomingMessage>;
