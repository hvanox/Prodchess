import type { GameSnapshot, SeatResult } from "@prod-chess/contracts";

/** How a finished game reads in one line, for the viewer or for a spectator. */
export type Verdict =
  | { kind: "aborted" | "win" | "loss" | "draw" }
  | { kind: "place"; n: number }
  | { kind: "winner"; name: string }
  | { kind: "team"; n: number };

/** Free-for-all is about places; 1v1 and teams are about winning, losing or a draw (everyone placed first). */
export function verdictFor(g: Pick<GameSnapshot, "mode" | "seats" | "yourSeat">, results: SeatResult[], aborted: boolean): Verdict {
  if (aborted) return { kind: "aborted" };
  const mine = g.yourSeat == null ? null : results.find((r) => r.seat === g.yourSeat);
  const best = results.find((r) => r.place === 1);
  if (g.mode !== "ffa") {
    if (results.every((r) => r.place === 1)) return { kind: "draw" };
    if (mine) return { kind: mine.place === 1 ? "win" : "loss" };
    if (best && g.mode !== "1v1") return { kind: "team", n: (best.seat % 2) + 1 };
  } else if (mine) return { kind: "place", n: mine.place };
  return { kind: "winner", name: (best && g.seats[best.seat]?.user.username) ?? "—" };
}
