import type { MoveRecord, Piece } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { positionsFor } from "./replay";

const p = (cell: string, type: Piece["type"], seat: number): Piece => ({ cell, type, seat, dead: false });
const mv = (ply: number, seat: number, from: string, to: string, promo?: MoveRecord["promo"]): MoveRecord => ({
  ply,
  seat,
  from,
  to,
  atMs: ply * 1000,
  ...(promo ? { promo } : {}),
});
const at = (pieces: Piece[], cell: string) => pieces.find((x) => x.cell === cell);

describe("positionsFor", () => {
  it("gives the start alone for an empty game", () => {
    const start = [p("e1", "K", 0)];
    expect(positionsFor(start, [])).toEqual([start]);
  });

  it("moves and captures", () => {
    const out = positionsFor([p("e4", "P", 0), p("d5", "P", 1)], [mv(0, 0, "e4", "d5")]);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual([p("d5", "P", 0)]);
    expect(out[0]).toHaveLength(2); // earlier positions are untouched
  });

  it("brings the rook along when the classic king castles", () => {
    const [, kside] = positionsFor([p("e1", "K", 0), p("h1", "R", 0)], [mv(0, 0, "e1", "g1")]);
    expect(at(kside, "f1")?.type).toBe("R");
    const [, qside] = positionsFor([p("e8", "K", 1), p("a8", "R", 1)], [mv(0, 1, "e8", "c8")]);
    expect(at(qside, "d8")?.type).toBe("R");
  });

  it("removes the pawn taken en passant", () => {
    const [, , after] = positionsFor([p("e5", "P", 0), p("d7", "P", 1)], [mv(0, 1, "d7", "d5"), mv(1, 0, "e5", "d6")]);
    expect(after).toEqual([p("d6", "P", 0)]);
  });

  it("sets the promoted type", () => {
    const [, after] = positionsFor([p("a7", "P", 0)], [mv(0, 0, "a7", "a8", "Q")]);
    expect(after).toEqual([p("a8", "Q", 0)]);
  });

  it("castles in a poly sector both ways", () => {
    const start = [p("s2r1c5", "K", 2), p("s2r1c2", "R", 2), p("s2r1c9", "R", 2)];
    const [, left] = positionsFor(start, [mv(0, 2, "s2r1c5", "s2r1c3")]);
    expect(at(left, "s2r1c4")?.type).toBe("R");
    const [, right] = positionsFor(start, [mv(0, 2, "s2r1c5", "s2r1c7")]);
    expect(at(right, "s2r1c6")?.type).toBe("R");
  });

  it("greys a seat whose king is captured on a poly board", () => {
    const start = [p("s0r3c5", "Q", 0), p("s1r1c5", "K", 1), p("s1r2c5", "P", 1)];
    const [, after] = positionsFor(start, [mv(0, 0, "s0r3c5", "s1r1c5")]);
    expect(at(after, "s1r2c5")?.dead).toBe(true);
    expect(at(after, "s1r1c5")).toEqual(p("s1r1c5", "Q", 0));
  });
});
