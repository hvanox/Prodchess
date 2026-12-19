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

Нужны Go ≥ 1.24, Node ≥ 22, pnpm, Docker с Compose v2.

```bash
cp .env.example .env
make up        # всё в docker: http://localhost:3000
make dev       # без docker: сервер :8080 + web :3000
make test
```

Правило: контракт в `packages/contracts` меняется только вместе с фикстурой и Go-структурой, через оркестратора.
