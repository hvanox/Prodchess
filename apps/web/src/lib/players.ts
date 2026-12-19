/** Page ground and accent, mirrored from tokens.css for palette maths. */
export const BG = "#0B0B0C";
export const LIME = "#DDF23A";

/**
 * Army colours for seats 0–7 (spec §5): bright enough for the near-black ground,
 * hue-spaced around the wheel and kept well clear of the lime accent (~66°).
 */
export const PLAYER_COLORS = [
  "#FF6B5E", // coral
  "#57B4FF", // blue
  "#3FD991", // mint
  "#FFAE3D", // amber
  "#B394FF", // violet
  "#2CCFD6", // cyan
  "#FF7EB6", // pink
  "#E58CF5", // orchid
] as const;

export function playerColor(seat: number): string {
  return PLAYER_COLORS[((seat % 8) + 8) % 8];
}
