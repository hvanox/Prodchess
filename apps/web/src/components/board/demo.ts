/**
 * Dev showcase only: a starting position and a few pseudo-legal moves so the board can be clicked through
 * before the backend exists. Real games always use the server's legalMoves.
 */
import type { BoardGeometry, CellId, LegalMove, Piece, PieceType } from "@prod-chess/contracts";

const BACK: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
/** Poly back rank by column c2..c9, as the server sets it (king c5, queen c6). */
const POLY_BACK: PieceType[] = ["R", "N", "B", "K", "Q", "B", "N", "R"];
const FILES = "abcdefgh";

/** The starting layout, the same as the server's (replays rebuild positions from it). */
export function startingPieces(g: BoardGeometry): Piece[] {
  const out: Piece[] = [];
  if (g.variant === "classic") {
    for (let f = 0; f < 8; f++) {
      out.push({ cell: `${FILES[f]}1`, type: BACK[f], seat: 0, dead: false });
      out.push({ cell: `${FILES[f]}2`, type: "P", seat: 0, dead: false });
      out.push({ cell: `${FILES[f]}7`, type: "P", seat: 1, dead: false });
      out.push({ cell: `${FILES[f]}8`, type: BACK[f], seat: 1, dead: false });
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

function classicMoves(pieces: Piece[], seat: number): LegalMove[] {
  const at = new Map(pieces.map((p) => [p.cell, p]));
  const dir = seat === 0 ? 1 : -1;
  const moves: LegalMove[] = [];
  const free = (f: number, r: number) => f >= 0 && f < 8 && r >= 1 && r <= 8 && !at.has(`${FILES[f]}${r}`);
  const enemy = (f: number, r: number) => {
    const p = at.get(`${FILES[f]}${r}`);
    return !!p && p.seat !== seat;
  };
  for (const p of pieces) {
    if (p.seat !== seat || p.dead) continue;
    const f = FILES.indexOf(p.cell[0]);
    const r = Number(p.cell.slice(1));
    const add = (tf: number, tr: number) => {
      const to = `${FILES[tf]}${tr}` as CellId;
      if ((tr === 8 || tr === 1) && p.type === "P") (["Q", "R", "B", "N"] as const).forEach((promo) => moves.push({ from: p.cell, to, promo }));
      else moves.push({ from: p.cell, to });
    };
    if (p.type === "P") {
      if (free(f, r + dir)) {
        add(f, r + dir);
        if ((r === 2 || r === 7) && free(f, r + 2 * dir)) add(f, r + 2 * dir);
      }
      for (const df of [-1, 1]) if (f + df >= 0 && f + df < 8 && enemy(f + df, r + dir)) add(f + df, r + dir);
    }
    if (p.type === "N") {
      for (const [df, dr] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
        const tf = f + df;
        const tr = r + dr;
        if (tf >= 0 && tf < 8 && tr >= 1 && tr <= 8 && (free(tf, tr) || enemy(tf, tr))) add(tf, tr);
      }
    }
  }
  return moves;
}

function polyMoves(pieces: Piece[], seat: number): LegalMove[] {
  const at = new Set(pieces.map((p) => p.cell));
  const moves: LegalMove[] = [];
  for (const p of pieces) {
    const m = /^s(\d)r(\d)c(\d+)$/.exec(p.cell);
    if (!m || p.seat !== seat || p.dead || p.type !== "P") continue;
    const [, s, r, c] = m.map(Number);
    for (const step of r === 2 ? [1, 2] : [1]) {
      const to = `s${s}r${r + step}c${c}` as CellId;
      if (r + step > 6 || at.has(to)) break;
      moves.push({ from: p.cell, to });
    }
  }
  return moves;
}

export function demoMoves(g: BoardGeometry, pieces: Piece[], seat: number | null): LegalMove[] {
  if (seat == null) return [];
  return g.variant === "classic" ? classicMoves(pieces, seat) : polyMoves(pieces, seat);
}

export function applyMove(pieces: Piece[], m: LegalMove): Piece[] {
  return pieces
    .filter((p) => p.cell !== m.to)
    .map((p) => (p.cell === m.from ? { ...p, cell: m.to, type: m.promo ?? p.type } : p));
}
