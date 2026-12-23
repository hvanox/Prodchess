/**
 * Board geometry from the contract fixtures (real generator output) for the mock API, the dev showcase and
 * tests. Pages ask the server instead: it has a board for every number of players.
 */
import { BoardGeometry } from "@prod-chess/contracts";
import classicJson from "@prod-chess/contracts/fixtures/board/classic.json";
import n4Json from "@prod-chess/contracts/fixtures/board/poly.n4.json";
import n8Json from "@prod-chess/contracts/fixtures/board/poly.n8.json";

export const CLASSIC_BOARD = BoardGeometry.parse(classicJson);
export const POLY_N4_BOARD = BoardGeometry.parse(n4Json);
export const POLY_N8_BOARD = BoardGeometry.parse(n8Json);
