/**
 * Dev showcase and mock server only: a few pseudo-legal moves so the board can be clicked through
 * before the backend exists. Real games always use the server's legalMoves.
 */
import type { BoardGeometry, CellId, LegalMove, Piece } from "@prod-chess/contracts";

const FILES = "abcdefgh";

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
