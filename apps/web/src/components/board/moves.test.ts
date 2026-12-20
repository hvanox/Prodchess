import type { LegalMove } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { movablesFrom, promotionsFor, targetsFor } from "./moves";

const legal: LegalMove[] = [
  { from: "e2", to: "e3" },
  { from: "e2", to: "e4" },
  { from: "g1", to: "f3" },
  { from: "a7", to: "a8", promo: "Q" },
  { from: "a7", to: "a8", promo: "R" },
  { from: "a7", to: "a8", promo: "B" },
  { from: "a7", to: "a8", promo: "N" },
  { from: "a7", to: "b8", promo: "Q" },
];

describe("moves", () => {
  it("lists cells that have a legal move", () => {
    expect([...movablesFrom(legal)].sort()).toEqual(["a7", "e2", "g1"]);
  });
  it("lists targets with their promotion options", () => {
    expect(targetsFor(legal, "e2")).toEqual(new Map([["e3", []], ["e4", []]]));
    expect(targetsFor(legal, "a7").get("a8")).toEqual(["Q", "R", "B", "N"]);
    expect(targetsFor(legal, "h1").size).toBe(0);
  });
  it("returns promotion choices only for promoting moves", () => {
    expect(promotionsFor(legal, "a7", "a8")).toEqual(["Q", "R", "B", "N"]);
    expect(promotionsFor(legal, "a7", "b8")).toEqual(["Q"]);
    expect(promotionsFor(legal, "e2", "e4")).toEqual([]);
  });
});
