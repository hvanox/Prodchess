/**
 * Rebuilds every position of a finished game from its starting layout and the move list of a GameRecord,
 * so the board can step through it. Mirrors the server's rules for what a move does to other pieces:
 * classic castling and en passant, poly castling (king c5→c3 with rook c2→c4, c5→c7 with rook c9→c6),
 * promotion, and a captured king greying its seat on a poly board.
 */
import type { MoveRecord, Piece } from "@prod-chess/contracts";

const CLASSIC = /^([a-h])([1-8])$/;
const POLY = /^s(\d)r(\d)c(\d+)$/;

/** The extra rook move if `from → to` by this king is a castle, else null. */
function castleRook(king: Piece, from: string, to: string): [string, string] | null {
  if (king.type !== "K") return null;
  const c = CLASSIC.exec(from);
  const ct = CLASSIC.exec(to);
  if (c && ct) {
    const df = ct[1].charCodeAt(0) - c[1].charCodeAt(0);
    if (c[1] !== "e" || c[2] !== ct[2] || Math.abs(df) !== 2) return null;
    const r = c[2];
    return df > 0 ? [`h${r}`, `f${r}`] : [`a${r}`, `d${r}`];
  }
  const p = POLY.exec(from);
  const pt = POLY.exec(to);
  if (!p || !pt || p[1] !== pt[1] || p[2] !== "1" || pt[2] !== "1" || p[3] !== "5") return null;
  const s = p[1];
  if (pt[3] === "3") return [`s${s}r1c2`, `s${s}r1c4`];
  if (pt[3] === "7") return [`s${s}r1c9`, `s${s}r1c6`];
  return null;
}

/** The pawn taken en passant if a classic pawn moves diagonally onto an empty square. */
function enPassantVictim(pawn: Piece, from: string, to: string, occupied: boolean): string | null {
  if (pawn.type !== "P" || occupied) return null;
  const f = CLASSIC.exec(from);
  const t = CLASSIC.exec(to);
  if (!f || !t || f[1] === t[1]) return null;
  return `${t[1]}${f[2]}`;
}

function step(pieces: Piece[], m: MoveRecord): Piece[] {
  const mover = pieces.find((p) => p.cell === m.from);
  if (!mover) return pieces; // a record out of step with the layout: keep the board as it was
  const victim = pieces.find((p) => p.cell === m.to);
  const rook = castleRook(mover, m.from, m.to);
  const ep = enPassantVictim(mover, m.from, m.to, !!victim);
  let next = pieces
    .filter((p) => p.cell !== m.to && p.cell !== ep)
    .map((p) => {
      if (p.cell === m.from) return { ...p, cell: m.to, type: m.promo ?? p.type };
      if (rook && p.cell === rook[0]) return { ...p, cell: rook[1] };
      return p;
    });
  if (victim?.type === "K" && POLY.test(m.to)) {
    next = next.map((p) => (p.seat === victim.seat ? { ...p, dead: true } : p));
  }
  return next;
}

/** positions[i] is the board after i moves; positions[0] is the start. */
export function positionsFor(start: Piece[], moves: readonly MoveRecord[]): Piece[][] {
  const out: Piece[][] = [start];
  for (const m of moves) out.push(step(out[out.length - 1], m));
  return out;
}

export type MoveFacts = { piece: Piece["type"] | null; victim: Piece | null; promo: Piece["type"] | null; classic: boolean };

/** What a move did, from the position before it: which piece moved, what it took, what it became. */
export function describeMove(before: readonly Piece[], m: MoveRecord): MoveFacts {
  const mover = before.find((p) => p.cell === m.from) ?? null;
  let victim = before.find((p) => p.cell === m.to) ?? null;
  if (!victim && mover) {
    const ep = enPassantVictim(mover, m.from, m.to, false);
    victim = ep ? (before.find((p) => p.cell === ep) ?? null) : null;
  }
  return { piece: mover?.type ?? null, victim, promo: m.promo ?? null, classic: CLASSIC.test(m.from) };
}
