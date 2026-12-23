/**
 * What a move does to the pieces on the board. The server decides which moves are legal and sends only
 * from/to, so the live game and the replay both work out the rest here: classic castling and en passant,
 * poly castling (king c5→c3 with rook c2→c4, c5→c7 with rook c9→c6), promotion, and a captured king
 * greying its army on a poly board.
 */
import type { BoardGeometry, CellId, Piece, PieceType } from "@prod-chess/contracts";

export type BoardMove = { from: CellId; to: CellId; promo?: PieceType };

const CLASSIC = /^([a-h])([1-8])$/;
const POLY = /^s(\d)r(\d)c(\d+)$/;

export const isClassicCell = (id: CellId) => CLASSIC.test(id);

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

/** The cell of the pawn taken en passant: a classic pawn moved diagonally onto an empty square. */
function enPassantCell(pawn: Piece, from: string, to: string): string | null {
  if (pawn.type !== "P") return null;
  const f = CLASSIC.exec(from);
  const t = CLASSIC.exec(to);
  return f && t && f[1] !== t[1] ? `${t[1]}${f[2]}` : null;
}

/** The piece `m` takes, if any. */
export function victimOf(pieces: readonly Piece[], m: BoardMove): Piece | null {
  const direct = pieces.find((p) => p.cell === m.to);
  if (direct) return direct;
  const mover = pieces.find((p) => p.cell === m.from);
  const ep = mover && enPassantCell(mover, m.from, m.to);
  return (ep && pieces.find((p) => p.cell === ep)) || null;
}

export function applyMove(pieces: Piece[], m: BoardMove): Piece[] {
  const mover = pieces.find((p) => p.cell === m.from);
  if (!mover) return pieces; // out of step with the server: keep the board as it was
  const victim = victimOf(pieces, m);
  const rook = castleRook(mover, m.from, m.to);
  const next = pieces
    .filter((p) => p !== victim)
    .map((p) => {
      if (p === mover) return { ...p, cell: m.to, type: m.promo ?? p.type };
      if (rook && p.cell === rook[0]) return { ...p, cell: rook[1] };
      return p;
    });
  return victim?.type === "K" && !victim.dead && POLY.test(m.to) ? knockOut(next, victim.seat) : next;
}

/** An eliminated seat on a poly board: its king leaves, the rest of the army turns grey (spec §3.2). */
export function knockOut(pieces: Piece[], seat: number): Piece[] {
  return pieces
    .filter((p) => !(p.seat === seat && p.type === "K"))
    .map((p) => (p.seat === seat && !p.dead ? { ...p, dead: true } : p));
}

const CLASSIC_BACK: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
/** Poly back rank by column c2..c9, as the server sets it (king c5, queen c6). */
const POLY_BACK: PieceType[] = ["R", "N", "B", "K", "Q", "B", "N", "R"];
const FILES = "abcdefgh";

/** The starting layout, the same as the server's: replays rebuild positions from it. */
export function startingPieces(g: BoardGeometry): Piece[] {
  const out: Piece[] = [];
  if (g.variant === "classic") {
    for (let f = 0; f < 8; f++) {
      out.push({ cell: `${FILES[f]}1`, type: CLASSIC_BACK[f], seat: 0, dead: false });
      out.push({ cell: `${FILES[f]}2`, type: "P", seat: 0, dead: false });
      out.push({ cell: `${FILES[f]}7`, type: "P", seat: 1, dead: false });
      out.push({ cell: `${FILES[f]}8`, type: CLASSIC_BACK[f], seat: 1, dead: false });
    }
    return out;
  }
  for (let s = 0; s < g.n; s++) {
    for (let c = 2; c <= 9; c++) {
      out.push({ cell: `s${s}r1c${c}`, type: POLY_BACK[c - 2], seat: s, dead: false });
      out.push({ cell: `s${s}r2c${c}`, type: "P", seat: s, dead: false });
    }
  }
  return out;
}
