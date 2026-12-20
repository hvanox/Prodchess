import type { PieceType } from "@prod-chess/contracts";

/**
 * PRODchess pixel piece set (original, drawn for this project in Lotti's voxel style).
 * 12×12 body masks: "#" body, "x" dark detail. The outline and the voxel side are derived.
 */
export const PIECE_MASKS: Record<PieceType, readonly string[]> = {
  P: [
    "............",
    ".....##.....",
    "....####....",
    "....####....",
    ".....##.....",
    "....####....",
    ".....##.....",
    ".....##.....",
    "....####....",
    "...######...",
    "..########..",
    "..########..",
  ],
  R: [
    "............",
    "..##.##.##..",
    "..########..",
    "..########..",
    "...######...",
    "...######...",
    "...##x###...",
    "...######...",
    "...######...",
    "..########..",
    ".##########.",
    ".##########.",
  ],
  N: [
    "......#.....",
    ".....###....",
    "....#####...",
    "...###x###..",
    "..#########.",
    ".#####.####.",
    ".###...####.",
    "......#####.",
    ".....######.",
    "....#######.",
    "..#########.",
    ".##########.",
  ],
  B: [
    ".....##.....",
    "....####....",
    "...###x##...",
    "...##x###...",
    "...######...",
    "....####....",
    ".....##.....",
    "....####....",
    ".....##.....",
    "....####....",
    "..########..",
    "..########..",
  ],
  Q: [
    ".#...##...#.",
    ".#...##...#.",
    ".##.####.##.",
    ".##########.",
    "..########..",
    "...######...",
    "....####....",
    "....####....",
    "...######...",
    "...######...",
    "..########..",
    ".##########.",
  ],
  K: [
    ".....##.....",
    "....####....",
    ".....##.....",
    "..##.##.##..",
    ".##########.",
    ".##########.",
    "..########..",
    "...######...",
    "...######...",
    "...######...",
    "..########..",
    ".##########.",
  ],
};

export type Rect = { x: number; y: number; w: number };

/** Horizontal runs of the cells matching `pred`, on a grid offset by 1 so the outline fits. */
function runs(rows: readonly string[], pred: (x: number, y: number) => boolean, size: number): Rect[] {
  const out: Rect[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!pred(x, y)) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < size && pred(x + w, y)) w++;
      out.push({ x, y, w });
      x += w;
    }
  }
  return out;
}

export type PieceSprite = { outline: Rect[]; body: Rect[]; base: Rect[]; detail: Rect[] };

/** Build the 14×14 sprite: 1px outline around the body, a darker base band, dark details. */
export function spriteFor(type: PieceType): PieceSprite {
  const rows = PIECE_MASKS[type];
  const N = 14;
  const at = (x: number, y: number) => rows[y - 1]?.[x - 1] ?? ".";
  const filled = (x: number, y: number) => at(x, y) !== ".";
  const outline = (x: number, y: number) =>
    !filled(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => filled(x + dx, y + dy));
  return {
    outline: runs(rows, outline, N),
    body: runs(rows, filled, N),
    base: runs(rows, (x, y) => filled(x, y) && y >= 11, N),
    detail: runs(rows, (x, y) => at(x, y) === "x", N),
  };
}
