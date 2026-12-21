/** Game time shown at a replay position: the moment of the last move made, 0 at the start, open at the end. */
export function timeAt(moves: readonly { atMs: number }[], ply: number): number {
  if (ply >= moves.length) return Number.POSITIVE_INFINITY;
  return ply === 0 ? 0 : moves[ply - 1].atMs;
}
