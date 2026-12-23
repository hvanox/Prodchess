import { BoardGeometry, type Mode } from "@prod-chess/contracts";
import { useApi } from "./useApi";

/** Where the server serves the board of a game. Its geometry never changes, so the browser caches it. */
export const boardPath = (mode: Mode, n: number) => (mode === "1v1" ? "/boards/classic" : `/boards/poly?n=${n}`);

/** Board geometry for a game: classic, or the polygon with one sector per seat. Waits while `game` is null. */
export function useBoard(game: { mode: Mode; n: number } | null) {
  return useApi(game ? boardPath(game.mode, game.n) : null, BoardGeometry);
}
