# AGENTS.md — fullstack

Перед изменениями прочитай этот файл, а также `frontend/SKILL.md` (если работаешь в
`frontend/`) или `backend/AGENTS.md` + `backend/SKILL.md` (если работаешь в `backend/`).
Обзор репозитория и правила по папкам — в [`README.md`](./README.md).

## Карта папок и правила

- **Корень**: `package.json` — только скрипты-агрегаторы (`lint`, `test`, `test:e2e`,
  `build`, `format`) и dev-инструменты (`husky`, `lint-staged`, `prettier`,
  `commitlint`). `.husky/pre-commit` → `npx lint-staged` (Prettier + oxlint затронутых
  пакетов, конфиг в `.lintstagedrc.mjs`); `.husky/commit-msg` → `commitlint`
  (`commitlint.config.mjs`); `.husky/pre-push` → `npm test`. `.env`, `dist/`,
  `coverage/`, `node_modules/` не коммитить. Хуки не обходить без крайней необходимости.
- **Коммиты**: только Conventional Commits — `<type>(<scope>): <summary>` (`type` из
  `feat/fix/docs/style/refactor/perf/test/build/ci/chore/revert`; `scope` обязателен,
  lower-case, например `frontend`, `backend`, `api`, `auth`, `products`, `orders`, `crm`,
  `husky`, `deps`, `docs`; summary без заглавной буквы в начале и без точки в конце,
  заголовок ≤ 100 символов). Один коммит — одно логическое изменение; тело — через
  пустую строку, breaking changes — `BREAKING CHANGE: ...`.
- **`backend/src/<domain>/`** (`auth`, `users`, `products`, `orders`, `departments`,
  `employees`, `tasks`, `audit`, `notifications`, `redis`, `storage`, `metrics`, `logging`,
  `health`):
  один NestJS-модуль на домен, тонкие контроллеры, логика/транзакции в сервисах,
  DTO с валидацией в `dto/`, важные мутации пишутся в аудит. Относительные импорты
  с `.js`, никаких `__dirname`/`jest`. `products` поддерживает v1 (`{ data, meta }`)
  и v2 (`{ items, pagination }` + computed fields); `departments/employees/tasks`
  item-эндпоинты отдают сырые сущности. Изменения формы ответа синхронизировать с
  фронтом и `backend/SKILL.md` + `frontend/SKILL.md`.
- **`backend/src/common/`** — только общая инфраструктура (guards, decorators, filters,
  middleware, pagination, password, типы) без бизнес-логики; unit-тесты `*.spec.ts` рядом.
- **`backend/src/config/`, `database/seeds/`** — env-валидация/Swagger и идемпотентный seed.
- **`backend/test/`** — только e2e (`*.e2e-spec.ts`), отдельная БД `*_test`, без правок
  dev-базы; запуск `npm --prefix backend run test:e2e`.
- **`frontend/src/app/`** — инициализация: providers, router (lazy pages), guards, styles.
- **`frontend/src/pages/<page>/`** — тонкие страницы-маршруты (`index.tsx`, экспорт
  `XxxPage`): `PageHeader` + `Card.page-card` + таблица/фильтры/модалки; без axios.
- **`frontend/src/widgets/`, `features/`, `entities/`** — крупные блоки, пользовательские
  действия и доменное состояние; слои импортируют только вниз:
  `app → pages → widgets → features → entities → shared`.
- **`frontend/src/shared/`** — `api/http.ts` (axios, Bearer, refresh на 401),
  `api/endpoints.ts` (все вызовы API и распаковка ответов), `config`, `lib`, `types`, `ui`.
- **`frontend/src/test/` и `*.spec.ts(x)`** — Vitest + jsdom + Testing Library, тесты
  лежат рядом с кодом. Покрывать критичное поведение (utils, session, http refresh,
  endpoints contract, guards, ключевые страницы), а не снапшоты.
- Frontend: только Ant Design 6, TanStack Query для серверного состояния, Zustand —
  для сессии; ошибки через `getErrorMessage`; без TS `enum`; типы через `import type`.

## Проверки после изменений

- Frontend: `npm --prefix frontend run lint`, `npm --prefix frontend test`,
  `npm --prefix frontend run build`.
- Backend: `npm --prefix backend run lint`, `npm --prefix backend test`; при изменении
  API/БД/транзакций/кэша — `npm --prefix backend run test:e2e`.
- Корень: `npm run lint`, `npm test`, при необходимости `npm run build`.
- Добавляй сфокусированные тесты на новое/изменённое поведение; при изменении контракта
  API обновляй типы, endpoints, страницы и документацию (`SKILL.md`).
