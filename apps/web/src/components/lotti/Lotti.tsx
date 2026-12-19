import { LOTTI_COLORS, LOTTI_DEPTH, LOTTI_HEAD_ROWS, LOTTI_ROWS } from "./sprite";

type Run = { x: number; y: number; w: number; c: string };

/** Merge horizontal pixel runs of one colour into single rects. */
function runs(rows: readonly string[]): Run[] {
  const out: Run[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let w = 1;
      while (row[x + w] === ch) w++;
      if (ch !== ".") out.push({ x, y, w, c: LOTTI_COLORS[ch] });
      x += w;
    }
  });
  return out;
}

const FULL = runs(LOTTI_ROWS);
const HEAD = runs(LOTTI_ROWS.slice(0, LOTTI_HEAD_ROWS));
const DEPTH = 0.55;

export type LottiProps = {
  /** "full" — whole axolotl; "head" — crowned head for the logo and avatars */
  variant?: "full" | "head";
  className?: string;
  /** accessible name; omit for decorative use */
  title?: string;
};

export function Lotti({ variant = "full", className, title }: LottiProps) {
  const cells = variant === "full" ? FULL : HEAD;
  const h = variant === "full" ? LOTTI_ROWS.length : LOTTI_HEAD_ROWS;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${24 + DEPTH} ${h + DEPTH}`}
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g fill={LOTTI_DEPTH} transform={`translate(${DEPTH} ${DEPTH})`}>
        {cells.map((r) => (
          <rect key={`d${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
        ))}
      </g>
      <g>
        {cells.map((r) => (
          <rect key={`${r.x}-${r.y}`} data-part="pixel" x={r.x} y={r.y} width={r.w} height={1} fill={r.c} />
        ))}
      </g>
    </svg>
  );
}
