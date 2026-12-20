---
name: PRODchess
description: Шахматы до восьми игроков на одной доске — тёмная редакция в семье PRODнимашки.
colors:
  bg: "#0b0b0c"
  surface: "rgb(255 255 255 / 0.045)"
  surface-2: "rgb(255 255 255 / 0.075)"
  surface-hover: "rgb(255 255 255 / 0.1)"
  surface-menu: "#1a1a1d"
  line: "rgb(255 255 255 / 0.09)"
  line-strong: "rgb(255 255 255 / 0.16)"
  ink: "#f3f2ee"
  ink-2: "#b3b1aa"
  ink-3: "#8a8882"
  lime: "#ddf23a"
  lime-hover: "#e6f75c"
  lime-ink: "#151704"
  lime-glow: "rgb(221 242 58 / 0.14)"
  lavender: "#d9d4ff"
  lavender-ink: "#1d1a3a"
  danger: "#ff8a7a"
  p0-coral: "#ff6b5e"
  p1-cyan: "#2ccfd6"
  p2-amber: "#ffae3d"
  p3-violet: "#a487ff"
  p4-mint: "#3fd991"
  p5-pink: "#ff7eb6"
  p6-blue: "#57b4ff"
  p7-orchid: "#d46be8"
  classic-white: "#f2efe6"
  classic-black: "#4a4a52"
  classic-black-outline: "#cfcbc0"
  glow-warm: "rgb(120 60 40 / 0.45)"
  sq-light: "#3a3a41"
  sq-dark: "#1d1d21"
  sq-neutral: "#141416"
  sq-center: "#232327"
typography:
  display:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3rem, 2rem + 4.6vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.96
    letterSpacing: "-0.035em"
  h1:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 1.8rem + 3vw, 4.5rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
  h2:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.25rem + 0.9vw, 2rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
  stat:
    fontFamily: "Martian Mono, ui-monospace, monospace"
    fontSize: "clamp(2.5rem, 2rem + 2vw, 3.5rem)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.04em"
    fontFeature: "\"tnum\""
  mono-micro:
    fontFamily: "Martian Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    letterSpacing: "-0.02em"
rounded:
  seg: "2px"
  inner: "12px"
  control: "14px"
  card: "18px"
  feature: "24px"
  pill: "999px"
spacing:
  gutter: "clamp(16px, 3vw, 32px)"
  wrap: "1216px"
  header-h: "68px"
  grid-gap: "16px"
  card-pad: "24px"
  section: "72px"
components:
  button-lime:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.lime-ink}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "52px"
  button-lime-hover:
    backgroundColor: "{colors.lime-hover}"
  button-dark:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "52px"
  button-dark-hover:
    backgroundColor: "{colors.surface-hover}"
  button-ghost:
    textColor: "{colors.ink-2}"
    padding: "0 8px"
    height: "52px"
  sign-in-pill:
    backgroundColor: "{colors.lavender}"
    textColor: "{colors.lavender-ink}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "40px"
  nav-link:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "44px"
  nav-link-active:
    textColor: "{colors.lime}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 52px 0 18px"
    height: "56px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "24px"
  card-hover:
    backgroundColor: "{colors.surface-2}"
  feature-card:
    backgroundColor: "{colors.lavender}"
    textColor: "{colors.lavender-ink}"
    rounded: "{rounded.feature}"
    padding: "40px 40px 36px"
---

# Design System: PRODchess

## Overview

**Creative North Star: «Тёмная редакция»**

Почти чёрная комната, в которой светятся только три вещи: лаймовая кнопка действия, крупные моноширинные числа и многосекторная доска. Всё остальное — полупрозрачные карточки, волосяные разделители и мягкие размытые световые пятна на фоне (`body::before`, три radial-gradient под `blur(40px)`). Сайт из семьи PRODнимашки: тот же лайм, та же лаванда, тот же пиксельный аксолотль Lotti.

Отвергаем утилитарную сетку Lichess и зелёно-деревянный клон Chess.com. Цвет — не декор, а сигнал: лайм значит «действие/сейчас», лаванда — «главная фича», восемь цветов игроков — «чьё это».

**Key Characteristics:**
- Тёмная земля `#0B0B0C`, один источник яркости на экран.
- Onest 800 с плотным трекингом в заголовках, Martian Mono в цифрах.
- Плоские тональные слои вместо теней; тень только у всплывающих слоёв.
- Пиксельно-воксельная графика (Lotti, фигуры) на сетке в 1 юнит.
- Одна GSAP-анимация входа на страницу; контент виден без JS.

## Colors

Нейтральная тёмная база с двумя пастельно-яркими акцентами и отдельной палитрой армий.

### Primary
- **Лайм** (`lime`): CTA «Найти игру», активный пункт навигации, первое большое число в статистике, фокус-кольцо, каретка ввода, выделение, точки ходов на доске, корона Lotti. Текст на лайме — только `lime-ink`.

### Secondary
- **Лаванда** (`lavender`): одна feature-карточка на экран, пилюля «Войти», арт-панель на странице входа, заполненные сегменты рейтинга, подсветка последнего хода (16%). Текст на лаванде — `lavender-ink`.

### Neutral
- **Земля** (`bg`): фон страницы и обводка клеток многоугольной доски.
- **Поверхности** (`surface` → `surface-2` → `surface-hover`): белый поверх земли с прозрачностью 4.5 / 7.5 / 10%. Карточка → её hover / тёмная кнопка → hover тёмной кнопки. Плотный `surface-menu` — только для всплывающих меню и пикера превращения.
- **Линии** (`line`, `line-strong`): разделители и рамки полей; `line-strong` — hover поля и рамка пикера.
- **Чернила**: `ink` — основной текст и значения; `ink-2` — вторичный текст, подписи, ghost-кнопки; `ink-3` — метаданные, ранги, подсказки, неактивная локаль.
- **Ошибка** (`danger`): рамка невалидного поля, текст ошибки, фон алерта `rgb(255 138 122 / 0.1)`.

### Цвета игроков
Восемь армий, по месту 0–7 (`src/lib/players.ts`, зеркало `--p0…--p7`): коралл, циан, янтарь, фиолетовый, мята, розовый, синий, орхидея — порядок подобран так, чтобы близкие тона не садились рядом на 8-секторной доске, а фиолетовый насыщеннее бледной лаванды интерфейса. В классике 1v1 армии белые и чёрные (решение пользователя): молочные `#f2efe6` и графитовые `#4a4a52`; у тёмных фигур светлый контур `#cfcbc0`, чтобы они читались на тёмных клетках. Тело фигуры красится в цвет армии, контур `#0e0e10`, нижняя полоса затемнена чёрным 28%. Стартовый лагерь на доске получает цвет владельца через `color-mix` (16% в светлых клетках, 12% в тёмных).

**The Palette Test Rule.** Каждый цвет игрока даёт контраст ≥ 4.5 к `#0B0B0C`, отстоит от лайма по тону больше чем на 25°, соседние тона — не ближе 20°. Это проверяет `src/lib/players.test.ts`; новый или изменённый цвет без прохождения теста не принимается.

### Доска
`sq-light` / `sq-dark` — клетки секторов, `sq-neutral` — нейтральные клетки, `sq-center` — центральная зона многоугольника. Метки поверх: выбранная клетка — лайм 28%, последний ход — лаванда 16%, шах — коралл `rgb(255 107 94 / 0.55)` с лёгким размытием, цели хода — лаймовая точка 85% или лаймовое кольцо взятия.

### Аватары
Пастельные пары фон/инициалы (`src/lib/avatar.ts`): лаванда, небо, персик, мята, роза, песок. Тон выбирается хешем имени; инициалы Onest 800, размер `0.34 × size`.

**The One Light Rule.** На экране одна лаймовая CTA и одна лавандовая карточка. Лайм не заливает фоны карточек и секций.

## Typography

**Display / Body:** Onest (латиница + кириллица, `next/font`), фолбэк `ui-sans-serif, system-ui`. Плотная, дружелюбная, тяжёлая в 800.
**Mono:** Martian Mono — все числа (класс `.num`: `tabular-nums`, трекинг −0.04em), коды режимов, метаданные, переключатель локали.

### Hierarchy
- **Display** (800, `--fs-display`, 0.96, −0.035em): вопрос героя на главной, по слову в маске.
- **H1** (800, `--fs-h1`, 1, −0.035em): заголовки страниц входа и заглушек.
- **H2** (800, `--fs-h2`): заголовки секций («Режимы»).
- **Title** (800, 1.375rem, 1.1, −0.025em): имя режима, заголовок панели. Feature-заголовок — 2rem.
- **Body** (400, 1rem, 1.5): основной текст; лиды — 1.125rem в `ink-2`.
- **Small / Micro** (0.875 / 0.75rem): подписи, метаданные.
- **Stat** (Martian Mono 500, `--fs-stat`): числа статистики; гигантская «8» feature-карточки — до 11rem, трекинг −0.08em.

Все `h1–h3`: 800, `text-wrap: balance`; абзацы — `text-wrap: pretty`.

## Layout

Контентная колонка `.wrap`: `min(100% − 2 × gutter, 1216px)`; шапка шире — 1376px. Шапка липкая, высота 68px, сетка `1fr auto 1fr` (логотип / навигация / аккаунт). Страница: отступы 56px сверху, 96px снизу; секции разделены 72px; шаг сетки карточек 16px.

Герой: две колонки `1fr : 1.04fr`, зазор 48px. Режимы — 4 колонки → 2 (≤1100px) → 1 (≤600px). Панели — 2 → 1 (≤900px). Вход: колонка формы до 440px + арт-панель, арт скрывается ≤900px. Брейкпоинты: 1100 / 900 / 600px. Десктоп ≥1280 — основной; узкие экраны складываются, не ломаются.

Цели касания — не меньше 44px (ссылки навигации, локаль, ряды, кнопка показа пароля).

## Elevation & Depth

Плоско, глубина — тональными слоями `surface`. Шапка: `rgb(11 11 12 / 0.72)` + `backdrop-filter: blur(18px) saturate(1.2)`.

**Shadow Vocabulary**
- `0 18px 40px -12px rgb(0 0 0 / 0.6)` — выпадающее меню аккаунта (0.7 — пикер превращения).
- `drop-shadow(0 18px 24px rgb(29 26 58 / 0.25))` — Lotti на лавандовой карточке (0.3 и 24/30px на арт-панели входа).
- `0 0 0 4px var(--lime-glow)` — фокус поля ввода.

**The Flat Room Rule.** Карточки и кнопки без теней; подъём на hover — `translateY(-2px)` и смена `surface`.

## Shapes

Скругления: 2px — сегменты рейтинга и точки мест; 10–12px — внутренние элементы (пункты меню, кнопки пикера, алерт); 14px — кнопки, поля, меню; 18px — карточки; 24px — лавандовые feature/арт-панели; пилюля — навигация, «Войти», «Повторить», skip-link; круг — аватары. Рамка — только `1px var(--line)` у полей и разделителей. Пиксельные формы (Lotti, фигуры, корона) — на целочисленной сетке, без сглаживания контуров.

## Components

**Кнопки** — плотные, 52px, Onest 700. `lime` — главное действие; `dark` (`surface-2`, иконка лайм) — вторичное; `ghost` (`ink-2`, стрелка ↗ уходит на 2px по диагонали) — третичное; `lavender` — редкий вариант. Hover: подъём −2px (кроме ghost); active: `scale(0.98)`; disabled: `opacity 0.7`, курсор `progress`. Фокус — глобальное лаймовое кольцо 2px, отступ 3px.

**Навигация** — пилюли 44px `ink-2`; hover — `ink` на `surface`; текущая страница (`aria-current`) — лаймовый текст и лаймовая черта 18×2px снизу, раскрывается `scaleX`.

**Аккаунт** — пилюля «Войти» (лаванда, 40px) или аватар 40px с меню (`surface-menu`, пункты 44px, иконки лайм).

**Поля** — 56px, `surface-2`, рамка белая 30% (≥ 3:1 к фону, WCAG 1.4.11); hover 45%; фокус — рамка лайм + `surface-2` + glow; ошибка — рамка `danger`, текст под полем. Место под подсказку/ошибку зарезервировано (`min-height: 1.4em`), форма не прыгает.

**Карточка режима** — `surface`, 18px, 24px; диаграмма доски режима 84px (`ModeGlyph`), код режима моно, название, описание, моно-метаданные под линией. Hover: подъём, `surface-2`, диаграмма поворачивается на −8°.

**Feature-карточка (сигнатурная)** — лаванда, 24px, гигантская моно «8», бледная (16%, multiply) 8-секторная доска, повёрнутая на −10° (на hover доворачивается до 12° за 1.2s), Lotti в углу.

**Статистика** — моно-числа (первое — лайм), рейтинг по режимам — 16 сегментов 8px, заполненные лавандой.

**Панели** — `surface`, ряды 60px через `line`; ссылка-ряд сдвигается на 6px на hover. Состояния: скелетон (shimmer 1.4s), пусто, ошибка с кнопкой «Повторить».

**Доска** — SVG, клетки по `data-shade`, движимая клетка светлеет на hover (`brightness 1.25`), фокус клетки — лаймовая обводка. Перетаскиваемая фигура увеличена до 1.12 с тенью. Пикер превращения — `surface-menu`, кнопки 48px.

**Аватар** — круг, пастельный тон по хешу имени, инициалы.

### Lotti
Аксолотль олимпиады PROD в короне ферзя. Два вида:
- **Голова** (вектор, `src/components/lotti/Lotti.tsx`) — знак PRODHugs (`mark.svg`) с лаймовой короной 12×5 (`#ddf23a`, тень `#a9bb1c`, камень `#f7ffc4`) на сетке 1 юнит. Только логотип в шапке (40px, без воксельной грани).
- **Полнотелый арт** (`src/components/lotti/LottiArt.tsx`, растры `src/assets/lotti/*.webp`, 900px, прозрачный фон) — сгенерирован в Nano Banana 3 по `docs/design/lotti/PROMPTS.md`, происхождение и промты в `docs/design/lotti/provenance/`. Позы: `queen` — feature-карточка главной; `knight` — арт-панель входа/регистрации; `thinking` — заглушки «скоро» и 404. Арт декоративный (`alt=""`), смысл всегда в тексте рядом.
Новый арт повторяет ту же пиксельную сетку, контур `#24232e`, воксельную грань и корону.

### Фигуры
Собственный пиксельный набор в стиле Lotti (`src/components/board/pieces.ts`): маски 12×12, спрайт 14×14 с выведенным контуром, затемнённым основанием и тёмными деталями.

### Движение
- **The One Entrance Rule.** Одна GSAP-анимация входа на страницу, через `<Enter>`; дети участвуют атрибутами `data-enter="line|up|card|pop"` (строка из маски `[data-mask]`, подъём, карточка из размытия, прыжок Lotti). Ease `expo.out`, длительности 0.9–1.2s.
- Пред-состояния скрытия живут в `globals.css` только под `.@media (scripting: enabled)` и `prefers-reduced-motion: no-preference`; через 2.5s CSS-фолбэк показывает всё сам. Без JS и при reduced motion контент виден сразу и не двигается.
- `CountUp` докручивает число от 0 один раз при появлении значения; итоговое число всегда в DOM.
- Ход на доске: фигура скользит со старой клетки 160ms (`MOVE_MS`, `power2.out`). DOM уже в финальном состоянии, поэтому клики во время анимации попадают в реальную позицию — анимация никогда не блокирует ввод. При reduced motion скольжения нет.
- Микро-переходы: `--dur-fast` 140ms (цвет, нажатие), `--dur` 240ms (подъём, появление меню), `--dur-slow` 600ms (Lotti, диаграммы); ease `--ease-out`.

### Тексты и языки
Все строки интерфейса — в `messages/ru.json` и `messages/en.json`, локаль в URL. Ни одной строки в компонентах. `src/i18n/messages-parity.test.ts` проверяет, что ключи обоих словарей совпадают; новый ключ добавляется в оба файла сразу.

## Do's and Don'ts

### Do:
- **Do** держать на экране одну лаймовую CTA (`#ddf23a` с `#151704`) и одну лавандовую карточку.
- **Do** писать любое число через `.num` (Martian Mono, `tabular-nums`).
- **Do** брать цвета армий только из `playerColor(seat)` и прогонять `players.test.ts` при любой правке палитры.
- **Do** вешать вход страницы на один `<Enter>` и атрибуты `data-enter`, проверяя страницу с выключенным JS и с reduced motion.
- **Do** держать цели касания ≥ 44px и фокус — лаймовым кольцом 2px.
- **Do** рисовать новую графику (фигуры, Lotti, иконки режимов) на пиксельной сетке в 1 юнит.

### Don't:
- **Don't** заливать лаймом фоны карточек и секций и ставить тёмный текст на лайм иначе чем `lime-ink`.
- **Don't** вводить цвет игрока ближе 25° к лайму или с контрастом ниже 4.5 к `#0b0b0c`.
- **Don't** добавлять тени карточкам и кнопкам — только всплывающим слоям из Shadow Vocabulary.
- **Don't** заводить вторую анимацию входа или скрывать контент без `.@media (scripting: enabled)`-гарда.
- **Don't** блокировать ввод на доске на время анимации хода и не удлинять скольжение сверх 160ms.
- **Don't** писать строки интерфейса прямо в компонентах.
