import { describe, expect, it } from "vitest";
import { formatClock, formatElapsed } from "./format";

describe("formatClock", () => {
  it.each([
    [180_000, "3:00"],
    [176_400, "2:57"],
    [60_000, "1:00"],
    [10_000, "0:10"],
    [9_449, "9.4"],
    [0, "0.0"],
    [-50, "0.0"],
  ])("%i ms → %s", (ms, out) => expect(formatClock(ms)).toBe(out));
});

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [8_400, "0:08"],
    [85_000, "1:25"],
    [723_000, "12:03"],
  ])("%i ms → %s", (ms, out) => expect(formatElapsed(ms)).toBe(out));
});
