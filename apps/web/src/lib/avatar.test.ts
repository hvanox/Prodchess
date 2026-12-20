import { describe, expect, it } from "vitest";
import { avatarFor, AVATAR_TONES } from "./avatar";

describe("avatarFor", () => {
  it("takes the first two letters, upper-cased", () => {
    expect(avatarFor("hqyoto").initials).toBe("HQ");
    expect(avatarFor("Мишаня").initials).toBe("МИ");
    expect(avatarFor("x").initials).toBe("X");
  });
  it("skips leading digits and underscores when letters exist", () => {
    expect(avatarFor("_42nana").initials).toBe("NA");
    expect(avatarFor("1234").initials).toBe("12");
  });
  it("is deterministic and picks from the pastel tones", () => {
    const a = avatarFor("basster284");
    expect(avatarFor("basster284")).toEqual(a);
    expect(AVATAR_TONES.map((t) => t.bg)).toContain(a.bg);
  });
});
