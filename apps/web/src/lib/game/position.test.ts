import type { Piece } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { applyMove, knockOut, victimOf } from "./position";

const p = (cell: string, type: Piece["type"], seat: number, dead = false): Piece => ({ cell, type, seat, dead });
const cells = (ps: Piece[]) => ps.map((x) => `${x.type}${x.cell}`).sort();

describe("applyMove", () => {
  it("castles the rook on both boards", () => {
    expect(cells(applyMove([p("e1", "K", 0), p("h1", "R", 0)], { from: "e1", to: "g1" }))).toEqual(["Kg1", "Rf1"]);
    expect(cells(applyMove([p("e8", "K", 1), p("a8", "R", 1)], { from: "e8", to: "c8" }))).toEqual(["Kc8", "Rd8"]);
    expect(cells(applyMove([p("s4r1c5", "K", 4), p("s4r1c9", "R", 4)], { from: "s4r1c5", to: "s4r1c7" }))).toEqual(["Ks4r1c7", "Rs4r1c6"]);
  });
  it("leaves the rook alone when the king only steps", () => {
    expect(cells(applyMove([p("e1", "K", 0), p("h1", "R", 0)], { from: "e1", to: "f1" }))).toEqual(["Kf1", "Rh1"]);
  });
  it("takes en passant", () => {
    const board = [p("e5", "P", 0), p("d5", "P", 1), p("f5", "P", 1)];
    expect(cells(applyMove(board, { from: "e5", to: "d6" }))).toEqual(["Pd6", "Pf5"]);
    expect(victimOf(board, { from: "e5", to: "d6" })?.cell).toBe("d5");
  });
  it("captures, promotes and does not change its input", () => {
    const board = [p("a7", "P", 0), p("b8", "N", 1)];
    expect(applyMove(board, { from: "a7", to: "b8", promo: "Q" })).toEqual([p("b8", "Q", 0)]);
    expect(board).toHaveLength(2);
  });
  it("keeps the board when the mover is not there", () => {
    const board = [p("a7", "P", 0)];
    expect(applyMove(board, { from: "h2", to: "h3" })).toBe(board);
  });
});

it("knockOut removes the king and greys the army", () => {
  expect(knockOut([p("s1r1c5", "K", 1), p("s1r2c5", "P", 1), p("s0r1c5", "K", 0)], 1)).toEqual([p("s1r2c5", "P", 1, true), p("s0r1c5", "K", 0)]);
});
