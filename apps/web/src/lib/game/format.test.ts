import { describe, expect, it } from "vitest";
import { formatClock } from "./format";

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
