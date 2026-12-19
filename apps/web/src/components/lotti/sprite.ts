/**
 * Lotti — voxel axolotl of the PROD olympiad, here wearing a queen's crown.
 * 24×27 pixel sprite. Legend:
 *   . empty   W body   S body shade   E eye   H eye highlight   C cheek   M mouth
 *   G gill    g gill tip   L crown   K crown band   O crown jewel
 * Rows 0–13 are the head (used by the logo), the rest is the body.
 */
export const LOTTI_ROWS = [
  ".......O...OO...O.......",
  ".......L...LL...L.......",
  ".......LL.LLLL.LL.......",
  ".......LLLLLLLLLL.......",
  "..g....KKKKOOKKKK....g..",
  "..gG..WWWWWWWWWWWW..Gg..",
  "g..GGWWWWWWWWWWWWWWGG..g",
  "gG..WWWWWWWWWWWWWWWW..Gg",
  ".GGGWWWEHWWWWWWEHWWWGGG.",
  "....WWWEEWWWWWWEEWWW....",
  "gGGGWWCCWWWMWMWWWCCWGGGg",
  "gG..WWWWWWWWMWWWWWWW..Gg",
  "....SWWWWWWWWWWWWWWS....",
  ".....SSWWWWWWWWWWSS.....",
  "......SWWWWWWWWWWS......",
  ".....WWWWWWWWWWWWWW.....",
  "....WWSWWWWWWWWWWSWW....",
  "...WWW.SWWWWWWWWS.WWW...",
  "...WS..WWWWWWWWWW..SW...",
  ".......WWWWWWWWWW.......",
  ".......WWWWWWWWWWWW.....",
  ".......SWWWWWWWWWWWWW...",
  "......WWWSWWWWSWWWWWWW..",
  "......WWW.SSSS..SSWWWWW.",
  "..................SWWWW.",
  "...................SWW..",
  "....................S...",
] as const;

export const LOTTI_HEAD_ROWS = 14;

export const LOTTI_COLORS: Record<string, string> = {
  W: "#f4f3fb",
  S: "#c5c0e6",
  E: "#1b1a24",
  H: "#f4f3fb",
  C: "#f6a3b4",
  M: "#1b1a24",
  G: "#f4f3fb",
  g: "#d9d4ff",
  L: "#ddf23a",
  K: "#b9cc22",
  O: "#ddf23a",
};

/** Voxel side faces: drawn under the sprite, offset down-right. */
export const LOTTI_DEPTH = "#4a4760";
