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
- **`backend/apps/<service>/src/<domain>/`** (`api-gateway` proxy/socket/health;
  `auth-service`: `auth`, `users`, `products`, `orders`, `chat`, `audit`, `otp`, `oauth`,
  `payments`, `internal-reports`, `database/seeds`, `health`; `employee-service`:
  `departments`, `employees`, `health`; `task-service`: `tasks`, `grpc`, `health`;
  `notification-service`: `notifications`, `email`, `sms`, `webhooks`, `common`, `health`;
  `report-service`: `reports`, `health`): один NestJS-модуль на домен, тонкие контроллеры,
  логика/транзакции в сервисах, DTO с валидацией в `dto/`, важные мутации пишутся в аудит.
  Относительные импорты с `.js`, никаких `__dirname`/`jest`. `products` поддерживает
  v1 (`{ data, meta }`) и v2 (`{ items, pagination }` + computed fields);
  `departments/employees/tasks` item-эндпоинты отдают сырые сущности (задачи — с
  вычисляемым `assignedEmployee`); новые домены (`notifications`, `email`, `sms`,
  `payments`, `webhooks`, `reports`) используют `{ data, meta }` / `{ data }`
  (исключения — `AuthResponse` и SSE-поток уведомлений). Изменения формы ответа
  синхронизировать с фронтом и `backend/SKILL.md` + `frontend/SKILL.md`.
- **`backend/libs/common/src/`** — только общая инфраструктура (guards, decorators, filters,
  middleware, tracing, kafka, outbox, redis, storage, metrics, logging, health helpers,
  database options) без бизнес-логики; unit-тесты `*.spec.ts` рядом.
- **`backend/libs/contracts/`** — Kafka-топики/конверт событий/retry-DLQ helpers и
  `grpc/employee/employee.proto`; менять контракты обратно-совместимо (`.v1`).
- **`backend/apps/*`** — отдельные сервисы со своими БД (`auth_db`, `employee_db`,
  `task_db`, `notification_db`, `report_db`), общаются только через gateway HTTP, internal
  HTTP (`x-internal-token`: report data endpoints, internal notifications/webhooks), gRPC
  (`task-service` → `employee-service`, metadata `x-internal-token`/`x-trace-id`, deadline
  2000ms) и Kafka (transactional outbox в employee/task). Секреты/порты/env — только в
  `backend/.env` (Compose `env_file: .env`), внутренние вызовы требуют `INTERNAL_API_KEY`
  в `x-internal-token`. Gateway проверяет JWT, вырезает поддельные
  `x-user-*`/`x-internal-token` и прокидывает доверенные заголовки, проксирует SSE
  уведомлений без таймаута и raw body для подписанных webhook-эндпоинтов.
- **`backend/libs/common/src/config/`, `apps/auth-service/src/database/seeds/`** —
  env-валидация/Swagger и идемпотентный seed.
- **`backend/test/`** — только e2e (`*.e2e-spec.ts`), отдельные БД `auth_test`,
  `employee_test`, `task_test`, `notification_test`, `report_test`, без правок dev-базы;
  запуск `npm --prefix backend run test:e2e`.
- **`frontend/src/app/`** — инициализация: providers, router (lazy pages), guards, styles.
- **`frontend/src/pages/<page>/`** — тонкие страницы-маршруты (`index.tsx`, экспорт
  `XxxPage`): `PageHeader` + `Card.page-card` + таблица/фильтры/модалки; без axios.
- **`frontend/src/widgets/`, `features/`, `entities/`** — крупные блоки, пользовательские
  действия и доменное состояние; слои импортируют только вниз:
  `app → pages → widgets → features → entities → shared`.
- **`frontend/src/shared/`** — `api/http.ts` (axios, Bearer, refresh на 401),
  `api/endpoints.ts` (все вызовы API и распаковка ответов), `api/notifications-stream.ts`
  (SSE через fetch + ReadableStream), `config`, `lib`, `types`, `ui`.
- **`frontend/src/test/` и `*.spec.ts(x)`** — Vitest + jsdom + Testing Library, тесты
  лежат рядом с кодом. Покрывать критичное поведение (utils, session, http refresh,
  endpoints contract, guards, ключевые страницы), а не снапшоты.
- Frontend: только Ant Design 6, TanStack Query для серверного состояния, Zustand —
  для сессии; ошибки через `getErrorMessage`; без TS `enum`; типы через `import type`.

## Проверки после изменений

- Frontend: `npm --prefix frontend run lint`, `npm --prefix frontend test`,
  `npm --prefix frontend run build`.
- Backend: `npm --prefix backend run lint`, `npm --prefix backend test`; при изменении
  API/БД/транзакций/кэша — `npm --prefix backend run test:e2e`; после изменений сервисов —
  `npm --prefix backend run build:all` (все 6 сервисов).
- Корень: `npm run lint`, `npm test`, при необходимости `npm run build`.
- Добавляй сфокусированные тесты на новое/изменённое поведение; при изменении контракта
  API обновляй типы, endpoints, страницы и документацию (`SKILL.md`).
