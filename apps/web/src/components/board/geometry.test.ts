import { BoardGeometry } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import classicJson from "@prod-chess/contracts/fixtures/board/classic.json";
import n4Json from "@prod-chess/contracts/fixtures/board/poly.n4.provisional.json";
import n8Json from "@prod-chess/contracts/fixtures/board/poly.n8.provisional.json";
import { centroid, inradius, layoutBoard, orientationFor } from "./geometry";

const classic = BoardGeometry.parse(classicJson);
const n4 = BoardGeometry.parse(n4Json);
const n8 = BoardGeometry.parse(n8Json);

describe("centroid / inradius", () => {
  it("finds the centre and inner radius of a square", () => {
    const sq: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    expect(centroid(sq)).toEqual([1, 1]);
    expect(inradius(sq, [1, 1])).toBeCloseTo(1);
  });
});

describe("orientationFor", () => {
  it("keeps white at the bottom and flips for black", () => {
    expect(orientationFor(classic, 0)).toBe(0);
    expect(orientationFor(classic, null)).toBe(0);
    expect(orientationFor(classic, 1)).toBeCloseTo(Math.PI);
  });

  it.each([
    [n4, 0], [n4, 1], [n4, 3], [n8, 0], [n8, 5], [n8, 7],
  ])("puts the seat's own sector at the bottom (%#)", (g, seat) => {
    const laid = layoutBoard(g, orientationFor(g, seat));
    const own = laid.cells.filter((c) => c.sector === seat);
    const avgY = own.reduce((s, c) => s + c.c[1], 0) / own.length;
    const avgX = own.reduce((s, c) => s + c.c[0], 0) / own.length;
    const [vx, vy, vw, vh] = laid.viewBox;
    expect(avgY).toBeGreaterThan(vy + vh * 0.7);
    expect(Math.abs(avgX - (vx + vw / 2))).toBeLessThan(vw * 0.05);
  });
});

describe("layoutBoard", () => {
  it.each([classic, n4, n8])("indexes every cell and fits them in the viewBox", (g) => {
    const laid = layoutBoard(g, orientationFor(g, 0));
    expect(laid.byId.size).toBe(g.cells.length);
    const [x, y, w, h] = laid.viewBox;
    for (const c of laid.cells) {
      expect(c.c[0]).toBeGreaterThan(x);
      expect(c.c[0]).toBeLessThan(x + w);
      expect(c.c[1]).toBeGreaterThan(y);
      expect(c.c[1]).toBeLessThan(y + h);
      expect(c.r).toBeGreaterThan(0);
      expect(c.d.startsWith("M")).toBe(true);
    }
  });
});
