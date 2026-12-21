import { DEFAULT_MULTIPLAYER_TIME_CONTROL, Mode, type TimeControl } from "@prod-chess/contracts";

/** Clock presets on the Play page, minutes + increment seconds. */
export const TIME_PRESETS: readonly TimeControl[] = [
  { initialSec: 60, incrementSec: 0 },
  { initialSec: 180, incrementSec: 0 },
  { initialSec: 180, incrementSec: 5 },
  { initialSec: 300, incrementSec: 5 },
  { initialSec: 600, incrementSec: 0 },
  { initialSec: 900, incrementSec: 10 },
];

/** FFA board sizes offered: the queue takes 4/6/8 or "any"; a lobby needs a number. */
export const FFA_SIZES = [4, 6, 8, "any"] as const;
export type FfaSize = (typeof FFA_SIZES)[number];

export type PlayChoice = { mode: Mode; n: FfaSize; timeControl: TimeControl };

export const timeKey = (tc: TimeControl) => `${tc.initialSec / 60}+${tc.incrementSec}`;
export const sameTime = (a: TimeControl, b: TimeControl) => a.initialSec === b.initialSec && a.incrementSec === b.incrementSec;

export function seatsFor(mode: Mode, n: FfaSize): number | null {
  if (mode === "1v1") return 2;
  if (mode === "2v2") return 4;
  if (mode === "4v4") return 8;
  return n === "any" ? null : n;
}

/** `?mode=ffa&n=6&tc=3+5` → a valid choice; anything unknown falls back to the defaults. */
export function parsePlayParams(q: { get(k: string): string | null }): PlayChoice {
  const mode = Mode.safeParse(q.get("mode")).data ?? "ffa";
  const rawN = q.get("n");
  const n = (FFA_SIZES as readonly (number | string)[]).includes(rawN === "any" ? "any" : Number(rawN))
    ? ((rawN === "any" ? "any" : Number(rawN)) as FfaSize)
    : 8;
  const timeControl = TIME_PRESETS.find((t) => timeKey(t) === q.get("tc")) ?? DEFAULT_MULTIPLAYER_TIME_CONTROL;
  return { mode, n, timeControl };
}

/** Lobby codes are 6 of [A-Z0-9]: accept lower case, spaces, dashes and a pasted link. */
export function normalizeCode(input: string): string | null {
  const tail = input.trim().split("/").filter(Boolean).at(-1) ?? "";
  const code = tail.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

/** queue.join payload for a choice. */
export function queuePayload(c: PlayChoice) {
  return { mode: c.mode, ...(c.mode === "ffa" ? { n: c.n } : {}), timeControl: c.timeControl };
}

/** POST /lobbies body for a choice; FFA "any" makes no sense for a lobby, so it seats 8. */
export function lobbyPayload(c: PlayChoice, rated: boolean) {
  return { mode: c.mode, ...(c.mode === "ffa" ? { n: c.n === "any" ? 8 : c.n } : {}), timeControl: c.timeControl, rated };
}

/** "Play again" after a game: the Play page opened on the same mode, clock and board size. */
export function playAgainHref(g: { mode: Mode; n: number; timeControl: TimeControl }): string {
  const q = new URLSearchParams({ mode: g.mode, tc: timeKey(g.timeControl) });
  if (g.mode === "ffa") q.set("n", String(g.n));
  return `/play?${q}`;
}
