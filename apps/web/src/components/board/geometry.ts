import type { BoardGeometry, Cell, CellId } from "@prod-chess/contracts";

export type Pt = [number, number];
export type LaidCell = Cell & {
  /** SVG path in rotated board space */
  d: string;
  /** centroid */
  c: Pt;
  /** distance from centroid to the nearest edge — sizes the piece */
  r: number;
};
export type LaidBoard = { cells: LaidCell[]; byId: Map<CellId, LaidCell>; viewBox: [number, number, number, number] };

/** Area-weighted centroid of a simple polygon. */
export function centroid(poly: Pt[]): Pt {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    x += (x0 + x1) * f;
    y += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-12) {
    return [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  }
  return [x / (3 * a), y / (3 * a)];
}

/** Shortest distance from `c` to any edge of `poly`. */
export function inradius(poly: Pt[], c: Pt): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - ax) * dx + (c[1] - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(c[0] - (ax + t * dx), c[1] - (ay + t * dy)));
  }
  return best;
}

function boardCentre(g: BoardGeometry): Pt {
  const [x, y, w, h] = g.viewBox;
  return [x + w / 2, y + h / 2];
}

/**
 * Rotation (radians, SVG y-down) that puts `seat`'s side at the bottom.
 * Classic: seat 0 (white) already sits at the bottom, seat 1 flips. Poly: the seat's sector points down.
 */
export function orientationFor(g: BoardGeometry, seat: number | null): number {
  if (seat == null) return 0;
  if (g.variant === "classic") return seat === 1 ? Math.PI : 0;
  const own = g.cells.filter((c) => c.sector === seat);
  if (!own.length) return 0;
  const [cx, cy] = boardCentre(g);
  const pts = own.map((c) => centroid(c.polygon as Pt[]));
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return Math.PI / 2 - Math.atan2(my - cy, mx - cx);
}

/** Rounded to 1e-3 so server and browser trig agree (otherwise SSR hydration mismatches). */
const round = (n: number) => Math.round(n * 1000) / 1000 || 0;
const fmt = (n: number) => round(n).toString();

/** Rotate every cell about the board centre and precompute what rendering needs. */
export function layoutBoard(g: BoardGeometry, angle: number, padRatio = 0.015): LaidBoard {
  const [cx, cy] = boardCentre(g);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rot = ([x, y]: Pt): Pt => {
    const dx = x - cx;
    const dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const cells: LaidCell[] = g.cells.map((cell) => {
    const poly = (cell.polygon as Pt[]).map(rot);
    for (const [x, y] of poly) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const [cx0, cy0] = centroid(poly);
    const c: Pt = [round(cx0), round(cy0)];
    return {
      ...cell,
      d: `M${poly.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}Z`,
      c,
      r: round(inradius(poly, c)),
    };
  });
  const pad = Math.max(maxX - minX, maxY - minY) * padRatio;
  return {
    cells,
    byId: new Map(cells.map((c) => [c.id, c])),
    viewBox: [round(minX - pad), round(minY - pad), round(maxX - minX + 2 * pad), round(maxY - minY + 2 * pad)],
  };
}

/**
 * Where to draw each seat's number: just beyond the outer edge of its own sector, on the ray from the board
 * centre through its camp. Also returns the viewBox grown to fit the labels.
 */
export function seatLabelPoints(laid: LaidBoard): { labels: { seat: number; c: Pt; r: number }[]; viewBox: LaidBoard["viewBox"] } {
  const [vx, vy, vw, vh] = laid.viewBox;
  const centre: Pt = [vx + vw / 2, vy + vh / 2];
  const bySeat = new Map<number, LaidCell[]>();
  for (const c of laid.cells) if (c.campOf != null) bySeat.set(c.campOf, [...(bySeat.get(c.campOf) ?? []), c]);
  let [minX, minY, maxX, maxY] = [vx, vy, vx + vw, vy + vh];
  const labels = [...bySeat.entries()].map(([seat, camp]) => {
    const mx = camp.reduce((s, c) => s + c.c[0], 0) / camp.length;
    const my = camp.reduce((s, c) => s + c.c[1], 0) / camp.length;
    const a = Math.atan2(my - centre[1], mx - centre[0]);
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    const sector = laid.cells.filter((c) => c.sector === camp[0].sector);
    const edge = Math.max(...sector.map((c) => (c.c[0] - centre[0]) * ux + (c.c[1] - centre[1]) * uy + c.r));
    const r = round((camp.reduce((s, c) => s + c.r, 0) / camp.length) * 0.95);
    const d = edge + r * 2.2;
    const c: Pt = [round(centre[0] + d * ux), round(centre[1] + d * uy)];
    const reach = r * 1.6;
    minX = Math.min(minX, c[0] - reach);
    minY = Math.min(minY, c[1] - reach);
    maxX = Math.max(maxX, c[0] + reach);
    maxY = Math.max(maxY, c[1] + reach);
    return { seat, c, r };
  });
  // keep the board square and centred
  const half = Math.max(centre[0] - minX, maxX - centre[0], centre[1] - minY, maxY - centre[1]);
  return { labels, viewBox: [round(centre[0] - half), round(centre[1] - half), round(2 * half), round(2 * half)] };
}
