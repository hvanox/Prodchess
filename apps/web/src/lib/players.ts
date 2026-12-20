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
export const CLASSIC_COLORS = ["#F2EFE6", "#34333B"] as const;

/** Pieces whose body is darker than the board get a light outline instead of the near-black one. */
export const LIGHT_OUTLINE = "#CFCBC0";
