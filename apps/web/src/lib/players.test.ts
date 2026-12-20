import { describe, expect, it } from "vitest";
import { contrast, hue } from "./color";
import { PLAYER_COLORS, playerColor, BG, LIME } from "./players";

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

describe("player palette", () => {
  it("has 8 distinct colours", () => {
    expect(PLAYER_COLORS).toHaveLength(8);
    expect(new Set(PLAYER_COLORS).size).toBe(8);
  });
  it.each(PLAYER_COLORS)("%s reads on the dark ground", (c) => {
    expect(contrast(c, BG)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(PLAYER_COLORS)("%s does not fight the lime accent", (c) => {
    expect(hueGap(hue(c), hue(LIME))).toBeGreaterThan(25);
  });
  it("neighbouring hues are at least 20° apart", () => {
    const hues = PLAYER_COLORS.map(hue).sort((a, b) => a - b);
    hues.forEach((h, i) => expect(hueGap(h, hues[(i + 1) % hues.length])).toBeGreaterThanOrEqual(20));
  });
  it("maps seats cyclically", () => {
    expect(playerColor(0)).toBe(PLAYER_COLORS[0]);
    expect(playerColor(9)).toBe(PLAYER_COLORS[1]);
  });
});
