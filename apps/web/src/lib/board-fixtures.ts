/**
 * The only place the web app imports board-geometry fixtures (mock API, showcase, tests).
 * After merging the backend branch the poly fixtures are renamed to poly.n4.json / poly.n8.json
 * (real generator output): update the two poly imports below and re-run `vitest -u` for board snapshots.
 */
import { BoardGeometry } from "@prod-chess/contracts";
import classicJson from "@prod-chess/contracts/fixtures/board/classic.json";
import n4Json from "@prod-chess/contracts/fixtures/board/poly.n4.provisional.json";
import n8Json from "@prod-chess/contracts/fixtures/board/poly.n8.provisional.json";

export const CLASSIC_BOARD = BoardGeometry.parse(classicJson);
export const POLY_N4_BOARD = BoardGeometry.parse(n4Json);
export const POLY_N8_BOARD = BoardGeometry.parse(n8Json);
