import { ClientMessage, CreateLobbyRequest } from "@prod-chess/contracts";
import { describe, expect, it } from "vitest";
import { lobbyPayload, normalizeCode, parsePlayParams, playAgainHref, queuePayload, seatsFor } from "./options";

const q = (s: string) => new URLSearchParams(s);

describe("parsePlayParams", () => {
  it("defaults to FFA on 8 with 3+5", () => {
    expect(parsePlayParams(q(""))).toEqual({ mode: "ffa", n: 8, timeControl: { initialSec: 180, incrementSec: 5 } });
  });
  it("reads mode, size and clock, ignoring junk", () => {
    expect(parsePlayParams(q("mode=2v2&n=6&tc=10%2B0"))).toEqual({ mode: "2v2", n: 6, timeControl: { initialSec: 600, incrementSec: 0 } });
    expect(parsePlayParams(q("mode=chess&n=5&tc=2%2B1"))).toEqual(parsePlayParams(q("")));
    expect(parsePlayParams(q("n=any")).n).toBe("any");
  });
});

describe("normalizeCode", () => {
  it("accepts case, spaces, dashes and links", () => {
    expect(normalizeCode("k7q2zp")).toBe("K7Q2ZP");
    expect(normalizeCode(" K7Q-2ZP ")).toBe("K7Q2ZP");
    expect(normalizeCode("https://chess.prodcontest.com/ru/lobby/K7Q2ZP")).toBe("K7Q2ZP");
  });
  it("rejects anything that is not six characters", () => {
    expect(normalizeCode("K7Q2Z")).toBeNull();
    expect(normalizeCode("K7Q2ZPX")).toBeNull();
    expect(normalizeCode("")).toBeNull();
  });
});

describe("payloads", () => {
  it("only FFA carries n, and both match the contract", () => {
    const ffa = { mode: "ffa" as const, n: "any" as const, timeControl: { initialSec: 180, incrementSec: 5 } };
    const duo = { ...ffa, mode: "1v1" as const };
    expect(ClientMessage.parse({ t: "queue.join", d: queuePayload(ffa) }).d).toEqual({ mode: "ffa", n: "any", timeControl: ffa.timeControl });
    expect(queuePayload(duo)).not.toHaveProperty("n");
    expect(CreateLobbyRequest.parse(lobbyPayload(ffa, true))).toEqual({ mode: "ffa", n: 8, timeControl: ffa.timeControl, rated: true });
    expect(CreateLobbyRequest.parse(lobbyPayload(duo, false))).not.toHaveProperty("n");
  });
  it("counts seats per mode", () => {
    expect([seatsFor("1v1", 8), seatsFor("2v2", 8), seatsFor("4v4", 4), seatsFor("ffa", 6), seatsFor("ffa", "any")]).toEqual([2, 4, 8, 6, null]);
  });
});

describe("playAgainHref", () => {
  it("keeps the mode and clock of the game just played", () => {
    expect(playAgainHref({ mode: "1v1", n: 2, timeControl: { initialSec: 180, incrementSec: 5 } })).toBe("/play?mode=1v1&tc=3%2B5");
  });
  it("adds the board size for FFA", () => {
    expect(playAgainHref({ mode: "ffa", n: 6, timeControl: { initialSec: 60, incrementSec: 0 } })).toBe("/play?mode=ffa&tc=1%2B0&n=6");
  });
});
