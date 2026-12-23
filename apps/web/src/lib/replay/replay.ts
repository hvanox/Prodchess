/** Rebuilds every position of a game from its starting layout and a GameRecord, so the board can step through it. */
import type { GameRecord, MoveRecord, Piece } from "@prod-chess/contracts";
import { applyMove, isClassicCell, knockOut, victimOf } from "@/lib/game/position";

type Outs = GameRecord["outs"];

/**
 * positions[i] is the board after i moves; positions[0] is the start. On a poly board the seats that were
 * out by then are greyed; in classic 1v1 the beaten side keeps its pieces and its king.
 */
export function positionsFor(start: Piece[], moves: readonly MoveRecord[], outs: Outs = []): Piece[][] {
  const poly = !isClassicCell(start[0]?.cell ?? "a1");
  const settle = (pieces: Piece[], ply: number) =>
    poly ? outs.filter((o) => o.ply === ply).reduce((ps, o) => knockOut(ps, o.seat), pieces) : pieces;
  const out: Piece[][] = [settle(start, 0)];
  for (const [i, m] of moves.entries()) out.push(settle(applyMove(out[i], m), i + 1));
  return out;
}

export type MoveFacts = { piece: Piece["type"] | null; victim: Piece | null; promo: Piece["type"] | null; classic: boolean };

/** What a move did, from the position before it: which piece moved, what it took, what it became. */
export function describeMove(before: readonly Piece[], m: MoveRecord): MoveFacts {
  return {
    piece: before.find((p) => p.cell === m.from)?.type ?? null,
    victim: victimOf(before, m),
    promo: m.promo ?? null,
    classic: isClassicCell(m.from),
  };
}
