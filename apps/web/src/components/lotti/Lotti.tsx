/**
 * Lotti — the PROD olympiad axolotl, in PRODchess wearing a queen's crown.
 * The head is the PRODнимашки mark (github.com/misshanya/PRODHugs, frontend/public/mark.svg, same project family);
 * the crown and the voxel side face are drawn here on the same 1-unit pixel grid.
 * A full-body chess Lotti will replace the head on large surfaces once the art is generated (see DESIGN.md).
 */

const HEAD = [
  ["#24232e", "M2 1h4v3h1v2h1V4h16v2h1V4h1V1h4v6h2v5h-1v2h1v5h-4v3H4v-3H0v-5h1v-2H0V7h2z"],
  ["#938eb3", "M3 2h2v3h1v2h3V5h14v2h3V5h1V2h2v8h-1v1h1V8h2v3h-1v2h-4v1h4v1h1v3h-4v3H5v-3H1v-3h1v-1h4v-1H2v-2H1V8h2v3h1v-1H3z"],
  ["#ebe8f8", "M3 2h2v3h1v2h3V5h14v2h3V5h1V2h2v4h-1v3h-2v2h3V8h2v2h-1v2h-5v2h5v1h1v2h-6v1h2v2H5v-2h2v-1H1v-2h1v-1h5v-2H2v-2H1V8h2v3h3V9H4V6H3z"],
  ["#fffaff", "M9 5h14v1H9zM3 2h2v1H3zM27 2h2v1h-2z"],
  ["#16171a", "M9 11h2v2H9zM20 12h3v1h-3zM13 14h1v1h4v-1h1v1h-1v1h-4v-1h-1z"],
  ["#ffac9f", "M8 14h2v1H8zM21 14h2v1h-2z"],
] as const;

/** Queen crown, 12×5, sitting on the head between the gills. "J" jewel, "#" gold, "s" shade. */
const CROWN = ["#....JJ....#", "#....##....#", "##..####..##", "############", "ssssssssssss"];
const CROWN_X = 10;
const CROWN_Y = -1;

type R = { x: number; y: number; w: number };
function rowRuns(pred: (x: number, y: number) => boolean, x0: number, x1: number, y0: number, y1: number): R[] {
  const out: R[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; ) {
      if (!pred(x, y)) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w <= x1 && pred(x + w, y)) w++;
      out.push({ x, y, w });
      x += w;
    }
  }
  return out;
}
const crownAt = (x: number, y: number) => CROWN[y - CROWN_Y]?.[x - CROWN_X] ?? ".";
const inCrown = (x: number, y: number) => crownAt(x, y) !== ".";
const CROWN_OUTLINE = rowRuns(
  (x, y) => !inCrown(x, y) && [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => inCrown(x + dx, y + dy))),
  CROWN_X - 1,
  CROWN_X + 12,
  CROWN_Y - 1,
  CROWN_Y + 4,
).filter((r) => r.y < CROWN_Y + 4); // the band's bottom edge rests on the head outline
const CROWN_FILL = {
  "#ddf23a": rowRuns((x, y) => crownAt(x, y) === "#", CROWN_X, CROWN_X + 11, CROWN_Y, CROWN_Y + 4),
  "#a9bb1c": rowRuns((x, y) => crownAt(x, y) === "s", CROWN_X, CROWN_X + 11, CROWN_Y, CROWN_Y + 4),
  "#f7ffc4": rowRuns((x, y) => crownAt(x, y) === "J", CROWN_X, CROWN_X + 11, CROWN_Y, CROWN_Y + 4),
};

function Art() {
  return (
    <>
      {HEAD.map(([fill, d]) => (
        <path key={fill} fill={fill} d={d} />
      ))}
      <g fill="#24232e">
        {CROWN_OUTLINE.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
        ))}
      </g>
      {Object.entries(CROWN_FILL).map(([fill, runs]) => (
        <g key={fill} fill={fill}>
          {runs.map((r) => (
            <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
          ))}
        </g>
      ))}
    </>
  );
}

export type LottiProps = {
  className?: string;
  /** accessible name; omit for decorative use */
  title?: string;
  /** draw the voxel side face (off for tiny sizes like the logo) */
  depth?: boolean;
};

export function Lotti({ className, title, depth = true }: LottiProps) {
  return (
    <svg
      className={className}
      viewBox={`0 ${CROWN_Y - 1} ${depth ? 33 : 32} ${depth ? 27 : 26}`}
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {depth && (
        <g transform="translate(1 1)" style={{ filter: "brightness(0) opacity(0.45)" }}>
          <Art />
        </g>
      )}
      <Art />
    </svg>
  );
}
