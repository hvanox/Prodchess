import type { Mode } from "@prod-chess/contracts";
import { CLASSIC_COLORS, playerColor } from "@/lib/players";

const SECTORS: Record<Mode, number> = { "1v1": 0, "2v2": 4, "4v4": 8, ffa: 6 };

function ngon(n: number, r: number, rot = -Math.PI / 2 - Math.PI / n): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

/** Tiny diagram of the board a mode is played on: 8×8, or N trapezoid sectors around a centre. */
export function ModeGlyph({ mode, n: nProp, className }: { mode: Mode; n?: number; className?: string }) {
  const n = nProp ?? SECTORS[mode];
  if (n === 0) {
    return (
      <svg viewBox="0 0 80 80" className={className} aria-hidden>
        {Array.from({ length: 64 }, (_, i) => {
          const x = i % 8;
          const y = Math.floor(i / 8);
          const own = y < 2 ? "#6b6a75" : y > 5 ? CLASSIC_COLORS[0] : null; // black lifted so it reads at glyph size
          return (
            <rect
              key={i}
              x={x * 10}
              y={y * 10}
              width={10}
              height={10}
              fill={own ?? ((x + y) % 2 ? "var(--sq-dark)" : "var(--sq-light)")}
              opacity={own ? ((x + y) % 2 ? 0.75 : 1) : 1}
            />
          );
        })}
      </svg>
    );
  }
  const outer = ngon(n, 38);
  const inner = ngon(n, 12);
  // A sector is 10 columns × 6 rows; the camp is rows 1–2, columns 2–9 (spec §3.1).
  const lerp = (a: [number, number], b: [number, number], t: number): [number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  return (
    <svg viewBox="-40 -40 80 80" className={className} aria-hidden>
      {outer.map((p, i) => {
        const q = outer[(i + 1) % n];
        const pi = inner[i];
        const qi = inner[(i + 1) % n];
        const at = (row: number, col: number) => lerp(lerp(p, pi, row / 6), lerp(q, qi, row / 6), col / 10);
        const team = mode === "ffa" ? i : i % 2;
        return (
          <g key={i}>
            <polygon points={pts([p, q, qi, pi])} fill={i % 2 ? "#26262b" : "#34343a"} />
            <polygon points={pts([at(0, 1), at(0, 9), at(2, 9), at(2, 1)])} fill={playerColor(team)} />
          </g>
        );
      })}
      <polygon points={pts(inner)} fill="#1c1c20" />
    </svg>
  );
}
