/**
 * Every server frame the web app understands.
 *
 * TEMPORARY: `game.update` (a seat leaves without a move: resign / flag / disconnect) is defined in the backend
 * branch's contracts (B5). Until that merges, this file mirrors its schema so the client and the mock already
 * handle it. After the merge: delete GameUpdateCompat and use `ServerMessage` directly (it will include GameUpdate).
 */
import { GameEvent, LegalMove, ServerMessage } from "@prod-chess/contracts";
import { z } from "zod";

const Seat = z.number().int().min(0).max(7);

export const GameUpdateCompat = z.strictObject({
  t: z.literal("game.update"),
  d: z.strictObject({
    gameId: z.string(),
    ply: z.number().int().min(0),
    clocksMs: z.array(z.number().int()),
    turnSeat: Seat,
    round: z.number().int().min(1),
    legalMoves: z.array(LegalMove).optional(),
    events: z.array(GameEvent),
  }),
  rid: z.string().max(64).optional(),
});

export const IncomingMessage = z.union([ServerMessage, GameUpdateCompat]);
export type IncomingMessage = z.infer<typeof IncomingMessage>;
