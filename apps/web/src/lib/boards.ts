import type { BoardGeometry } from "@prod-chess/contracts";
import { CLASSIC_BOARD, POLY_N4_BOARD, POLY_N8_BOARD } from "./board-fixtures";

/**
 * Board geometry for a game. The server serves it at GET /boards/{classic|poly?n=}; the web app uses the same
 * generator output from the contract fixtures (N=4, N=8), falling back to N=8.
 */
export function geometryFor(mode: string, n: number): BoardGeometry {
  if (mode === "1v1") return CLASSIC_BOARD;
  return n === 4 ? POLY_N4_BOARD : POLY_N8_BOARD;
}
