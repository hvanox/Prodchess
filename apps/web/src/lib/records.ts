import type { GameSummary } from "@prod-chess/contracts";

export type Outcome = { kind: "win" } | { kind: "loss" } | { kind: "draw" } | { kind: "place"; place: number; of: number };

/** How a finished game went for one player: win/loss/draw in 1v1 and team modes, a place in FFA. */
export function outcomeFor(g: GameSummary, username: string): Outcome | null {
  const me = g.players.find((p) => p.username === username);
  if (!me || me.place == null) return null;
  if (g.mode === "ffa") return { kind: "place", place: me.place, of: g.players.length };
  if (me.place > 1) return { kind: "loss" };
  const shared = g.players.some((p) => p.place === 1 && (g.mode === "1v1" ? p.seat !== me.seat : p.team !== me.team));
  return shared ? { kind: "draw" } : { kind: "win" };
}

export function winRate(stats: { played: number; won: number }): number | null {
  return stats.played ? Math.round((stats.won / stats.played) * 100) : null;
}
