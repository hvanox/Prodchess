# Лотти для PRODchess — промты для Nano Banana 3

Референсы (прикладывать к каждому промту):
1. `ref-prodhugs-recap.png` — эталон стиля: пиксельный воксельный Лотти из PRODнимашек (тёмный контур, смещённая серо-фиолетовая грань, подмигивание).
2. `ref-prodhugs-mark.svg` (отрендерить в PNG 512px) — каноническая голова и палитра.
3. `ref-prodchess-crowned-head.png` — наша корона-ферзь на голове (что уже стоит в шапке и на главной).

Общие требования (добавлять в конец каждого промта):
> Same character and exact pixel-art style as reference 1: chunky pixel art on a coarse grid, 2-pixel near-black outline #24232E, off-white body #EBE8F8 with lavender shading #938EB3, voxel side face offset down-right in dark grey-violet, rosy cheeks #FFAC9F, one eye open, one winking. Lime crown #DDF23A with darker lime shade #A9BB1C. Transparent background, character centered with ~8% padding, no text, no drop shadow on the ground, no gradients, no anti-aliasing. 2048×2048 PNG.

## 1. Герой главной — Лотти-ферзь в полный рост

> Lotti the axolotl mascot from reference 1, full body, standing proudly with chest out, wearing a small lime queen's crown (five points with round tips, like reference 3) between its head gills, one paw raised in a friendly wave, tail curling to the right. Pose as confident and playful as reference 1. [общие требования]

## 2. Вход и регистрация — Лотти обнимает коня

> Lotti the axolotl mascot from reference 1, full body, sitting and hugging a chess knight piece almost as tall as itself, cheek pressed against the knight's head, eyes happily closed. The knight is in the same pixel style, solid lime #DDF23A with a darker lime shade #A9BB1C and the same dark outline. Lotti wears the lime queen crown from reference 3. [общие требования]

## 3. Пустые состояния и 404 — Лотти задумался над доской

> Lotti the axolotl mascot from reference 1, full body, sitting cross-legged, one paw on its chin, looking puzzled at a single small chess pawn in front of it. Wears the lime queen crown from reference 3, slightly tilted. The pawn is lavender #D9D4FF with the same dark outline. [общие требования]

Куда положить результат: `apps/web/public/lotti/` → `lotti-queen.png`, `lotti-knight.png`, `lotti-thinking.png`. Компонент `Lotti` переключится на картинки для больших поверхностей; голова в шапке остаётся векторной.
