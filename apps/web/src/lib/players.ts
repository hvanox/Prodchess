import type { CSSProperties } from "react";
import { luminance } from "./color";

/** Page ground and accent, mirrored from tokens.css for palette maths. */
export const BG = "#0B0B0C";
export const LIME = "#DDF23A";

/**
 * Army colours for seats 0–7 (spec §5): bright enough for the near-black ground,
 * hue-spaced around the wheel and kept well clear of the lime accent (~66°).
 */
export const PLAYER_COLORS = [
  "#FF6B5E", // coral
  "#2CCFD6", // cyan
  "#FFAE3D", // amber
  "#A487FF", // violet (saturated, clear of the pale lavender accent)
  "#3FD991", // mint
  "#FF7EB6", // pink
  "#57B4FF", // blue
  "#D46BE8", // orchid
] as const;

export function playerColor(seat: number): string {
  return PLAYER_COLORS[((seat % 8) + 8) % 8];
}

/** Classic 1v1 keeps the familiar white and black armies (user decision 2026-12-20): milk and graphite. */
export const CLASSIC_COLORS = ["#F2EFE6", "#4A4A52"] as const;

/** Pieces whose body is darker than the board get a light outline instead of the near-black one. */
export const LIGHT_OUTLINE = "#CFCBC0";

/** Seat colours too dark to carry dark text or to read on the surface (the graphite classic army). */
export function isDarkSeat(color: string): boolean {
  return luminance(color) < 0.2;
}

/** Inline style for a seat chip or swatch: dark seats get light ink and a light ring. */
export function seatChipStyle(color: string): CSSProperties {
  return isDarkSeat(color)
    ? { background: color, color: "var(--ink)", boxShadow: `0 0 0 1px ${LIGHT_OUTLINE}` }
    : { background: color };
}

/** Colour for a seat's name in running text. */
export function seatTextColor(color: string): string {
  return isDarkSeat(color) ? LIGHT_OUTLINE : color;
}
