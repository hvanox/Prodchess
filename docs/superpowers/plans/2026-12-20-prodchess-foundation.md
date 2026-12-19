# PRODchess — Foundation & Roadmap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Поднять монорепо PRODchess с общими контрактами фронт↔бэк и локальным окружением `docker compose up`, чтобы фронтенд- и бэкенд-агент могли работать параллельно, не ломая друг друга.

**Architecture:** Монорепо: `apps/web` (Next.js), `apps/server` (Go), `packages/contracts` (TS-типы + JSON-фикстуры — единый источник истины для сообщений), `deploy/` (Compose). Next проксирует `/api/*` и `/ws` на Go-сервер — один origin, cookie-сессии без CORS. Каждая сторона доказывает совместимость, декодируя одни и те же фикстуры.

**Tech Stack:** Go 1.24+, Postgres 17, Redis 7, Node 22+ / pnpm 9, Next.js 15 (App Router), TypeScript 5, GSAP 3, next-intl, Docker Compose v2.

**Spec:** `docs/superpowers/specs/2026-12-20-prodchess-design.md`

## Global Constraints

- Название продукта в UI: **PRODchess** (жирное `PROD` + обычное `chess`); слаг/имена образов: `prod-chess`.
- Режимы (строковые коды везде): `1v1`, `2v2`, `4v4`, `ffa`. FFA: `n` ∈ 3…8; быстрый поиск FFA: `n` ∈ {4, 6, 8} или `any`.
- Поли-доска: сектор 10 столбцов × 6 рядов; старт — ряды 1–2, столбцы 2–9; столбцы 1 и 10 в рядах 1–2 нейтральные.
- Контроль по умолчанию для мультиплеера: `{"initialSec":180,"incrementSec":5}`; лимит FFA — 150 кругов.
- Очки: P=1, N=3, B=3, R=5, Q=9, мат/взятие короля +20, пат — +20 себе, последний выживший +20.
- Только аккаунты (логин+пароль). Нет гостей, нет Telegram в v1.
- Языки: `ru`, `en` с первого дня; сервер отдаёт **коды** ошибок/событий, не текст.
- Десктоп первым: целевая ширина ≥ 1280px.
- Порты локально: web 3000, server 8080, postgres 5432, redis 6379.
- Сессия: HttpOnly cookie `pc_session`, SameSite=Lax.

## Review Focus

1. **Два вкладки одного игрока / переподключение посреди партии** — второе соединение получает тот же снапшот, ходы с обеих вкладок не дублируются (защита полем `ply`). Тест: фикстура `game.move` со старым `ply` → `error{code:"stale_ply"}` (Task 2 фикстура, проверяется бэкендом в M5).
2. **Ход не в свою очередь / от выбывшего игрока** — отклоняется кодом `not_your_turn` / `player_out`, позиция не меняется. Фикстуры ошибок в Task 2.
3. **Неизвестный тип сообщения или битый JSON по WS** — сервер отвечает `error{code:"bad_message"}` и не рвёт соединение. Тест в Task 3 (`TestWSRejectsUnknownType`).
4. **Сервер недоступен при загрузке web** — прокси отдаёт 502, страница показывает состояние «нет связи» вместо белого экрана. Тест-проверка в Task 4 (smoke со стоп-сервером).
5. **Отсутствующий перевод ru/en** — каждый ключ UI и каждый `ERROR_CODES` есть в обоих словарях; тест `messages-parity.test.ts` во фронт-вехе F1 (коды берутся из `@prod-chess/contracts`).

---

## Часть 1 — Фундамент (оркестратор / DevOps, эта сессия)

### Task 0: Инструменты на машине (делает пользователь)

На машине нет Go и Docker (есть Node 26 и npm). Нужны: `go`, `docker` + `docker compose`, `pnpm`.

- [ ] **Step 1:** Пользователь ставит пакеты (CachyOS/Arch): `sudo pacman -S go docker docker-compose docker-buildx`, `sudo systemctl enable --now docker`, `sudo usermod -aG docker $USER` (перелогиниться), `corepack enable pnpm`.
- [ ] **Step 2: Verify:** `go version` → ≥ go1.24; `docker compose version` → v2.x; `pnpm -v` → ≥ 9.

### Task 1: Скелет монорепо

**Files:**
- Create: `package.json` (pnpm workspaces root, scripts `dev`, `test`, `lint`), `pnpm-workspace.yaml` (`apps/web`, `packages/*`), `Makefile`, `README.md`, `.editorconfig`, `.env.example`
- Create: `apps/server/go.mod` (module `github.com/prod-chess/server`), `apps/server/cmd/server/main.go`, `apps/server/internal/httpapi/health.go`, `apps/server/internal/httpapi/health_test.go`
- Create: `apps/web/` — `create-next-app` (TS, App Router, ESLint, `src/`, без Tailwind — дизайн-система своя), `apps/web/next.config.ts` с rewrites

**Interfaces:**
- Produces: `GET /api/v1/health` → `200 {"status":"ok","version":"<git sha|dev>"}`. Makefile-цели: `make dev`, `make test`, `make up`, `make down`.

- [ ] **Step 1: Failing test** `TestHealth` в `health_test.go`: `httptest` GET `/api/v1/health` → код 200, тело содержит `"status":"ok"`.
- [ ] **Step 2:** `cd apps/server && go test ./...` → FAIL (handler не определён).
- [ ] **Step 3:** `func NewRouter(version string) http.Handler` в `internal/httpapi/router.go` (stdlib `net/http` ServeMux с паттернами Go 1.22 — без внешнего роутера), `health.go` — хендлер.
- [ ] **Step 4:** `go test ./...` → PASS.
- [ ] **Step 5:** `apps/web/next.config.ts`: `rewrites()` → `/api/:path*` и `/ws` на `process.env.SERVER_URL ?? "http://localhost:8080"`.
- [ ] **Step 6: Verify:** `go run ./cmd/server` + `pnpm --filter web dev` → `curl localhost:3000/api/v1/health` = `{"status":"ok",...}`.
- [ ] **Step 7: Commit** `chore: monorepo skeleton with health endpoint`.

### Task 2: Пакет контрактов `packages/contracts`

**Files:**
- Create: `packages/contracts/package.json` (name `@prod-chess/contracts`), `src/index.ts`, `src/api.ts`, `src/ws.ts`, `src/board.ts`, `src/errors.ts`
- Create: `packages/contracts/fixtures/{rest,ws,board}/*.json`
- Create: `packages/contracts/test/fixtures.test.ts` (vitest)
- Create: `apps/server/internal/contracts/types.go`, `apps/server/internal/contracts/fixtures_test.go`

**Interfaces (Produces — это и есть контракт, обе стороны обязаны соответствовать):**

```ts
// board.ts
export type Mode = "1v1" | "2v2" | "4v4" | "ffa";
export type PieceType = "K" | "Q" | "R" | "B" | "N" | "P";
export type CellId = string;            // 8×8: "e4"; поли: "s{sector}r{row}c{col}", напр. "s3r1c5"; центр: "z{index}"
export interface Cell { id: CellId; polygon: [number, number][]; shade: "light" | "dark" | "neutral" | "center"; sector: number | null; campOf: number | null }
export interface BoardGeometry { variant: "classic" | "poly"; n: number; viewBox: [number, number, number, number]; cells: Cell[] }
export interface TimeControl { initialSec: number; incrementSec: number }

// api.ts  (все под /api/v1)
export interface User { id: string; username: string; createdAt: string }
export interface Rating { mode: Mode; rating: number; rd: number; games: number }
// POST /auth/register {username,password} → 201 User | 409 username_taken | 400 invalid_username|weak_password
// POST /auth/login    {username,password} → 200 User (+cookie) | 401 bad_credentials
// POST /auth/logout → 204;  GET /me → 200 User | 401 unauthorized
// GET /users/{username} → { user: User; ratings: Rating[]; stats: { played: number; won: number } }
// GET /users/{username}/games?cursor= → { items: GameSummary[]; nextCursor: string | null }
// GET /games/{id} → GameRecord (ходы для повтора)
// GET /leaderboard?mode= → { mode: Mode; items: { rank: number; user: User; rating: number }[] }
// GET /boards/poly?n=8 | /boards/classic → BoardGeometry
// POST /lobbies { mode; n?; timeControl; rated } → { id; code }   (code: 6 символов A-Z0-9)
// GET /live → { items: GameSummary[] }

// ws.ts — один сокет /ws, конверт:
export interface Envelope<T extends string, D> { t: T; d: D; rid?: string }
// client→server: "queue.join" {mode; n?: number | "any"; timeControl}, "queue.leave" {},
//   "lobby.join" {code}, "lobby.seat" {seat; team?}, "lobby.start" {},
//   "game.watch" {gameId}, "game.unwatch" {gameId},
//   "game.move" {gameId; from: CellId; to: CellId; promo?: PieceType; ply: number},
//   "game.resign" {gameId}, "game.chat" {gameId; text}, "ping" {}
// server→client: "queue.matched" {gameId}, "lobby.state" {...}, "game.snapshot" GameSnapshot,
//   "game.moved" {gameId; ply; move; clocksMs: number[]; turnSeat; legalMoves?; events: GameEvent[]},
//   "game.over" {gameId; results: {seat: number; place: number; points: number; ratingDelta?: number}[]},
//   "game.chat" {gameId; seat; text; at}, "error" {code: ErrorCode; rid?}, "pong" {}
export interface Piece { cell: CellId; type: PieceType; seat: number; dead: boolean }
export interface SeatState { seat: number; user: User; team: number | null; color: string; status: "alive" | "out"; points: number; clockMs: number }
export interface GameSnapshot { gameId: string; mode: Mode; n: number; seats: SeatState[]; pieces: Piece[]; turnSeat: number; ply: number; round: number; legalMoves: { from: CellId; to: CellId; promo?: PieceType }[] }
export type GameEvent = { k: "check"; seat: number; by: number[] } | { k: "capture"; seat: number; piece: PieceType; points: number } | { k: "out"; seat: number; reason: "mate" | "stalemate" | "king_captured" | "resign" | "flag" | "disconnect" };
// errors.ts
export const ERROR_CODES = ["bad_message","unauthorized","not_your_turn","player_out","illegal_move","stale_ply","game_not_found","username_taken","invalid_username","weak_password","bad_credentials","lobby_full","lobby_not_found","rate_limited"] as const;
```

- [ ] **Step 1: Fixtures** — по одному JSON на каждый тип сообщения и ответа выше (`fixtures/ws/game.snapshot.ffa8.json` и т. д.), плюс `fixtures/board/classic.json` (64 клетки).
- [ ] **Step 2: Failing tests** — `fixtures.test.ts`: каждая фикстура парсится и проходит type-guard `isEnvelope`; `ERROR_CODES` уникальны. `fixtures_test.go`: `TestFixturesRoundTrip` — каждый JSON декодируется в Go-тип с `DisallowUnknownFields`, повторная сериализация семантически равна исходной.
- [ ] **Step 3:** run `pnpm --filter @prod-chess/contracts test` и `go test ./internal/contracts/...` → FAIL.
- [ ] **Step 4:** Реализовать TS-типы/guards и Go-структуры (`json`-теги совпадают с полями TS).
- [ ] **Step 5:** оба теста → PASS.
- [ ] **Step 6: Commit** `feat(contracts): shared REST/WS/board contracts with fixtures`.

**Правило для агентов:** изменение контракта = PR в `packages/contracts` (типы + фикстура + Go-структура) через оркестратора; ни одна сторона не меняет контракт молча.

### Task 3: WS-скелет на сервере

**Files:** Create `apps/server/internal/ws/hub.go`, `apps/server/internal/ws/hub_test.go`

**Interfaces:**
- Produces: `func Handler(h *Hub) http.Handler` на `/ws`; `type Hub` с `Register(topic string, fn func(c *Conn, d json.RawMessage) error)`. Встроены `ping→pong` и ответ `error{code:"bad_message"}`.

- [ ] **Step 1: Failing tests** `TestWSPingPong` (отправить `{"t":"ping","d":{}}` → получить `{"t":"pong","d":{}}`), `TestWSRejectsUnknownType` (`{"t":"nope","d":{}}` и `not json` → `error`/`bad_message`, соединение остаётся открытым — следующий `ping` получает `pong`).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Реализация на `github.com/coder/websocket`; лимит сообщения 16 KiB.
- [ ] **Step 4:** PASS. **Step 5: Commit** `feat(server): ws hub with ping and bad_message handling`.

### Task 4: Docker Compose для локалки

**Files:** Create `deploy/compose.yaml`, `deploy/server.Dockerfile`, `deploy/web.Dockerfile`, `.env.example` (`POSTGRES_PASSWORD`, `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`).

- [ ] **Step 1:** Сервисы: `postgres:17-alpine` (volume `pgdata`, healthcheck `pg_isready`), `redis:7-alpine`, `server` (dev: `air` hot-reload, монтирование `apps/server`), `web` (dev: `pnpm dev`, монтирование), `depends_on: condition: service_healthy`.
- [ ] **Step 2: Verify:** `make up` → `curl localhost:3000/api/v1/health` → `ok`; `docker compose -f deploy/compose.yaml ps` — все `healthy/running`.
- [ ] **Step 3: Verify отказ:** `docker compose stop server` → `curl -i localhost:3000/api/v1/health` → 502/500, web-страница `/` всё ещё отдаётся (200).
- [ ] **Step 4: Commit** `chore(deploy): local docker compose stack`.

### Task 5: CI-заготовка

**Files:** Create `.github/workflows/ci.yml` — jobs `server` (`go vet`, `go test ./...`), `web` (`pnpm i --frozen-lockfile`, `pnpm lint`, `pnpm test`, `pnpm build`), `contracts`.
- [ ] **Step 1: Verify локально:** `make test` проходит — то же, что делает CI.
- [ ] **Step 2: Commit** `ci: lint and test workflow` (активируется, когда появится удалённый репозиторий).

---

## Часть 2 — Дорожная карта агентов

Каждый агент **сам пишет детальный план своей вехи** (`superpowers:writing-plans` → `docs/superpowers/plans/2026-12-XX-<agent>-<milestone>.md`) по этому спеку и контрактам из Task 2, реализует через TDD и отчитывается оркестратору. Старт — после Task 1–2.

### Бэкенд-агент (Go) — зона: `apps/server/**`

| Веха | Результат | Готово, когда |
|---|---|---|
| B1 Геометрия поли-доски | `internal/rules/poly/geometry.go`: генерация клеток и смежности для N=3…8, `GET /boards/poly?n=` | интерактивная HTML-схема (`docs/design/board-moves.html`) показывает ходы каждой фигуры из выбранной клетки, включая границы секторов и центр; **пользователь утвердил** правила ходов, превращения, рокировки |
| B2 Правила classic | 1v1 по FIDE (можно `github.com/notnil/chess`) | perft-тесты на стандартных позициях |
| B3 Правила poly | легальные ходы, шах от нескольких, взятие короля, выбывание, серые фигуры, очки, конец партии, командные правила | таблица тестов на каждый пункт спека §3.2–3.3 |
| B4 Auth + БД | миграции (`goose`), `pgx`, регистрация/логин/сессии, `/me`, профили | REST соответствует фикстурам |
| B5 Партия реального времени | актор-горутина на партию, часы, `ply`-защита, снапшот/переподключение (60 с), запись ходов | Review Focus 1–2; рестарт сервера не теряет партию |
| B6 Матчмейкинг и лобби | очереди в Redis (FFA `n`/`any` 30 с, мин. 3), приватные лобби по ссылке/коду | сценарные тесты с 8 фейковыми клиентами |
| B7 Рейтинг, история, live, чат | Glicko-2 по режимам, `/leaderboard`, `/live`, зрители, чат, rate-limit | — |

### Фронтенд-агент (Next.js/TS/GSAP) — зона: `apps/web/**`

Скиллы: `taste-skill:design-taste-frontend`, `impeccable:impeccable`, `gsap-core`, `gsap-react`, `gsap-timeline`, `gsap-plugins`, `gsap-performance`, `gsap-utils`, `gsap-scrolltrigger`. Референсы: `docs/design/references/prod-*.png`, спек §5.

| Веха | Результат | Готово, когда |
|---|---|---|
| F1 Дизайн-система и каркас | токены (фон, лайм, лаванда, 8 цветов игроков), шрифты, `DESIGN.md`, шапка «Играть · Игроки · Сейчас · Рейтинг», `next-intl` `/ru` `/en` с тестом совпадения ключей, Лотти-плейсхолдер | impeccable-ревью без критичных замечаний |
| F2 Главная + вход/регистрация | главная по мотивам `prod-dashboard.png`, формы auth по REST-контракту | работает против реального B4 или моков из фикстур |
| F3 Рендер доски | SVG-доска из `BoardGeometry` (classic + poly N=3…8 из фикстур), фигуры, подсветка `legalMoves`, анимация хода ≤ 200 мс, `prefers-reduced-motion` | визуальные снапшоты 8×8, N=4, N=8 |
| F4 Партия | страница партии: часы всех мест, очки, события, чат, выбывание/серые фигуры, экран итогов; WS-клиент с переподключением | проходит сценарий на mock-WS из фикстур |
| F5 Лобби и поиск | выбор режима/контроля, очередь, приватное лобби по ссылке/коду, рассадка по командам | — |
| F6 Профиль, рейтинг, «Сейчас» | пьедестал с вкладками режимов, история и повтор партии, живые партии + лента событий | — |

### Оркестратор (эта сессия)

- Task 0–5, затем: ревью PR'ов контрактов, интеграционные прогоны `make up` после каждой вехи, сквозной e2e (Playwright) с B5+F4, позже — деплой на VPS (Compose + Caddy/TLS).
- Порядок синхронизации: F3 и B1 стартуют параллельно (F3 — по фикстуре classic и временной поли-фикстуре; после B1 фикстура заменяется реальной).
