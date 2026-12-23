# PRODchess

Шахматы для многих игроков: 1v1, 2v2, 4v4 и FFA до 8 игроков. Проект участников олимпиады PROD.

- Спек: `docs/superpowers/specs/2026-12-20-prodchess-design.md`
- План: `docs/superpowers/plans/2026-12-20-prodchess-foundation.md`

## Структура

| Путь | Что |
|---|---|
| `apps/server` | Go-сервер (REST `/api/v1`, WebSocket `/ws`) |
| `apps/web` | Next.js + TypeScript + GSAP |
| `packages/contracts` | общие типы и фикстуры сообщений фронт↔бэк |
| `deploy` | Docker Compose и Dockerfile'ы |

## Запуск

Нужны Go ≥ 1.26, Node ≥ 22, pnpm, Docker с Compose v2.

```bash
make up        # всё в docker: http://localhost:3000
make dev       # сервер :8080 и web :3000 на хосте, Postgres и Redis в docker
make test
```

`.env` создаётся из `.env.example` при первом запуске. Перед `make dev` один раз выполни `pnpm install`.

Тестам сервера нужна база: подними её через `make deps`, иначе эти тесты молча пропустятся. С заданной `TEST_DATABASE_URL`, как в CI, недоступная база считается ошибкой.

Только веб, без сервера, на данных из фикстур: `NEXT_PUBLIC_API_MOCK=1 pnpm dev`.

## Настройки

| Переменная | Кому | Что |
|---|---|---|
| `DATABASE_URL` | сервер | Postgres. Без неё нет аккаунтов, партий и истории |
| `REDIS_URL` | сервер | Redis. Без неё нет быстрого поиска и лобби |
| `ADDR` | сервер | адрес, по умолчанию `:8080` |
| `WS_ORIGINS` | сервер | хосты сайта через запятую, по умолчанию `localhost:3000` |
| `COOKIE_SECURE` | сервер | `true`, когда сайт работает по https |
| `DEV_ENDPOINTS` | сервер | `1` включает `/api/v1/dev/*`. В проде не включать |
| `SITE_URL` | веб, при сборке | публичный адрес: canonical, sitemap, превью ссылок |
| `SERVER_URL` | веб, при сборке | куда проксировать `/api` и `/ws` |

В проде перед вебом нужен обратный прокси с https, который дописывает `X-Forwarded-For`. По этому адресу
сервер считает неудачные входы; без него перебор ограничен только по имени, общим счётчиком на всех.

## Правила

Контракт в `packages/contracts` меняется только вместе с фикстурой и Go-структурой.
