import { describe, expect, it } from "vitest";
import { herePath, safeNext, withNext } from "./next-path";

describe("safeNext", () => {
  it("keeps an in-site path with its query", () => {
    expect(safeNext("/lobby/K7Q2ZP")).toBe("/lobby/K7Q2ZP");
    expect(safeNext("/play?mode=2v2")).toBe("/play?mode=2v2");
  });
  it("falls back home for anything that could leave the site", () => {
    for (const bad of [null, "", "lobby", "//evil.example", "/\\evil.example", "https://evil.example", "/%2F%2Fevil", " /play"]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("withNext", () => {
  it("adds the return path to an auth link", () => {
    expect(withNext("/login", "/lobby/K7Q2ZP")).toBe("/login?next=%2Flobby%2FK7Q2ZP");
  });
  it("leaves the link bare when the return path is home or unsafe", () => {
    expect(withNext("/register", "/")).toBe("/register");
    expect(withNext("/register", "//evil.example")).toBe("/register");
    expect(withNext("/login", "/login")).toBe("/login");
    expect(withNext("/login", "/register?next=%2Fplay")).toBe("/login");
  });
});

describe("herePath", () => {
  it("drops the locale prefix", () => {
    expect(herePath("/ru/lobby/K7Q2ZP")).toBe("/lobby/K7Q2ZP");
    expect(herePath("/en")).toBe("/");
    expect(herePath("/lobby/K7Q2ZP")).toBe("/lobby/K7Q2ZP");
  });
});
