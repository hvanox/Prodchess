# PRODchess web

Next.js (App Router), TypeScript, GSAP. Как запустить всё вместе, написано в [README репозитория](../../README.md).

```bash
pnpm dev                          # нужен Go-сервер на :8080
NEXT_PUBLIC_API_MOCK=1 pnpm dev   # без сервера, на фикстурах контракта
pnpm test && pnpm lint
```

- `src/lib/game`: состояние живой партии, `position.ts` знает, что ход делает с фигурами.
- `src/lib/ws`: сокет с переподключением и его заменитель для работы без сервера.
- `src/lib/seo.ts`: заголовки, canonical, hreflang и превью публичных страниц.
- `messages/{ru,en}.json`: все тексты. Ключи обоих файлов должны совпадать, это проверяет тест.
- `DESIGN.md` и `PRODUCT.md`: как сайт выглядит и для кого он.
