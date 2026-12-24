# Fullstack: NestJS API + React Admin Console

Монорепозиторий из двух независимых npm-пакетов (`backend/` и `frontend/`) и корневого
пакета с общими проверками и git-хуками.

- `backend/` — NestJS 12 монорепозиторий из 5 сервисов (`api-gateway` `:3010`,
  `auth-service` `:3003`, `employee-service` `:3002` + gRPC `:50051`, `task-service` `:3004`,
  `notification-service` `:3005`): PostgreSQL + TypeORM (отдельные БД `auth_db`,
  `employee_db`, `task_db`), JWT auth/refresh, роли, товары v1/v2, заказы с транзакциями,
  CRM (departments/employees/tasks), real-time чат (Socket.IO), Redis, S3, Kafka
  (versioned topics `*.v1`, retry `retry.1..3`, DLQ `*.dlq`), Transactional Outbox
  (`pessimistic_write` + `SKIP LOCKED`), идемпотентные уведомления (Redis `SET NX`,
  детерминированный `jobId = notification-event-<eventType>-<eventId>`), аудит, Swagger,
  метрики Prometheus/Grafana, структурированные логи в Elasticsearch/Kibana, unit и e2e тесты.
- `frontend/` — React 19 + Vite 8 + TypeScript админка/консоль проверки API по FSD:
  Ant Design 6, TanStack Query, Zustand, Axios, Socket.IO client, Vitest + Testing Library.

## Быстрый старт

```bash
# корневые инструменты (husky, lint-staged, prettier)
npm install

# backend
npm --prefix backend install
cd backend
cp .env.example .env
docker compose up -d postgres redis kafka kafka-init
npm run build:all
npm run db:seed
npm run start:auth       # :3003
npm run start:employee   # :3002 + gRPC :50051
npm run start:task       # :3004
npm run start:notification # :3005
npm run start:gateway    # :3010, http://localhost:3010/api/docs

# frontend (в отдельном терминале)
cd frontend
npm install
npm run dev              # http://localhost:5173, прокси /api, /health, /socket.io -> :3010
```

Демо-аккаунты и контракт API описаны в [`frontend/README.md`](./frontend/README.md),
[`frontend/SKILL.md`](./frontend/SKILL.md), [`backend/README.md`](./backend/README.md) и
[`backend/SKILL.md`](./backend/SKILL.md).

Анализ уязвимостей, сканеры (SonarQube, Semgrep, CodeQL, Gitleaks, AppScreener) и
рекомендации по безопасности — в [`docs/security.md`](./docs/security.md).

## Структура репозитория

```text
.
├── .husky/                  git hooks: pre-commit, commit-msg, pre-push
├── .lintstagedrc.mjs        форматирование и линт только затронутых файлов
├── commitlint.config.mjs    правила conventional commits
├── package.json             корневые scripts: lint / test / build / format / security:audit
├── sonar-project.properties настройки SonarQube
├── docker-compose.sonarqube.yml локальный SonarQube + scanner
├── .semgrep.yml, .gitleaks.toml правила SAST/secret-сканирования
├── .github/                 CI (security.yml) и dependabot
├── docs/security.md         обзор безопасности и запуск сканеров
├── AGENTS.md                краткие правила для агентов
├── backend/                 NestJS monorepo (свой package.json, lockfile, node_modules)
│   ├── nest-cli.json        проекты apps/* и libs/*
│   ├── apps/
│   │   ├── api-gateway/     public reverse proxy, Socket.IO proxy, /health, /metrics, docs
│   │   ├── auth-service/    auth, users, products, orders, chat, audit, seeds (auth_db)
│   │   ├── employee-service/ departments, employees, S3 images, gRPC (employee_db)
│   │   ├── task-service/    tasks, gRPC-клиент сотрудников, outbox (task_db)
│   │   └── notification-service/ Kafka consumer, BullMQ, retries/DLQ
│   ├── libs/
│   │   ├── common/src/      guards, config, database, kafka, outbox, redis, tracing, metrics, logging
│   │   └── contracts/       event envelope/topics + grpc/employee/employee.proto
│   ├── scripts/             write-entry.mjs (dist/apps/<service>/main.js)
│   ├── docker/              postgres init SQL, kafka create-topics.sh
│   ├── monitoring/          Prometheus config, Grafana provisioning and dashboard
│   ├── test/                e2e specs (auth_test/employee_test/task_test), gateway proxy tests
│   ├── docs/                дополнительные заметки (redis-and-s3.md, monitoring-and-logging.md)
│   ├── .env.example         env-шаблон (все переменные в одном backend/.env)
│   ├── .agents/.claude/     справочные NestJS agent skills (не runtime-код)
│   └── AGENTS.md, SKILL.md, README.md
└── frontend/                React SPA (свой package.json, lockfile, node_modules)
    ├── src/
    │   ├── app/             providers (QueryClient/AntD), router (lazy routes/guards), styles
    │   ├── pages/           страницы-маршруты: login, register, dashboard, products, orders,
    │   │                    users, departments, employees, tasks, chat, audit, profile, health
    │   ├── widgets/         крупные блоки: app-layout (Sider/Header/Content)
    │   ├── features/        CRUD-модалки форм по доменам (product/order/user/...)
    │   ├── entities/        доменные модели/состояние: session (Zustand, usePermissions)
    │   ├── shared/          api (http, endpoints, chat-socket, session-bridge), config, lib,
    │   │                    types, ui (DataTable/FilterBar/FormModal/...),
    │   │                    hooks (useTableState/useEditorModal/useApiMutation/...)
    │   └── test/            setup для Vitest + Testing Library
    ├── vitest.config.ts     jsdom + alias @ + setup
    └── AGENTS.md, SKILL.md, README.md
```

## Правила по папкам

### Корень

- `package.json` — только оркестрация (`lint`, `test`, `test:e2e`, `build`, `format`) и
  git-инструменты. Бизнес-код и зависимости приложений сюда не добавлять.
- `.husky/` — хуки:
  - `pre-commit` запускает `npx lint-staged`: для изменённых `backend/**/*.ts` и
    `frontend/**/*.{ts,tsx}` — Prettier с конфигом соответствующего пакета и `oxlint`
    пакета; для `**/*.{css,json,md}` — Prettier. Настройки в `.lintstagedrc.mjs`.
  - `commit-msg` проверяет сообщение коммита через `commitlint` (`commitlint.config.mjs`).
  - `pre-push` запускает `npm test` — unit-тесты backend и Vitest frontend.
  - Хуки устанавливаются автоматически при `npm install` в корне (`prepare` → `husky`).
- `.gitignore` — игнорирует `node_modules/`, `dist/`, `coverage/`, `.env`, `.husky/_/`.
- Не коммитить `.env`, `dist/`, `coverage/`, `node_modules/`, `*.tsbuildinfo`.
- Перед коммитом при необходимости исправлять причину, а не обходить хуки
  (`--no-verify` — только в исключительных случаях).

### Коммиты (Conventional Commits)

Формат: `<type>(<scope>): <summary>` — например `feat(frontend): add products filters`
или `fix(backend): rollback stock on failed order`.

- `type`: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`,
  `chore`, `revert`.
- `scope` обязателен, в нижнем регистре: `backend`, `frontend`, `api`, `auth`, `users`,
  `products`, `orders`, `audit`, `health`, `crm`, `departments`, `employees`, `tasks`,
  `chat`, `redis`, `storage`, `notifications`, `husky`, `deps`, `docs`.
- `summary`: коротко и по делу, в нижнем регистре (без `Sentence case`/`PascalCase`),
  без точки в конце; заголовок до 100 символов.
- Тело коммита (при необходимости) — через пустую строку: зачем и что изменилось,
  ограничения, ссылки на issue; breaking changes — `BREAKING CHANGE: ...`.
- Один коммит = одно логическое изменение; не смешивать несвязанные backend/frontend
  правки и форматирование. Сообщение проверяется автоматически хуком `commit-msg`.

### `backend/`

- Монорепозиторий NestJS: `apps/api-gateway`, `apps/auth-service`, `apps/employee-service`,
  `apps/task-service`, `apps/notification-service`. Публичный вход — только
  `api-gateway` (`:3010`), он проксирует HTTP и Socket.IO в сервисы, проверяет JWT и
  прокидывает доверенные `x-user-*`/`x-internal-token`. Секреты и порты — в одном
  `backend/.env` (без `apps/*/.env`), Compose использует `env_file: .env`.
- `apps/<service>/src/<domain>/` — отдельный NestJS-модуль на домен (`*.module.ts`,
  контроллеры, сервисы, сущности, `dto/`). Контроллеры тонкие: валидация DTO, вызов
  сервиса, аудит; бизнес-логика и транзакции — в сервисах. У каждого stateful-сервиса
  своя БД (`auth_db`, `employee_db`, `task_db`); в чужую БД напрямую не ходить.
- `apps/auth-service/src/` — auth, users, products (v1 `{ data, meta }` и v2
  `{ items, pagination }`), orders, audit, chat (REST + Socket.IO), database/seeds.
  Остатки и статусы заказов менять только в транзакциях.
- `apps/employee-service/src/` — departments, employees (HTTP + gRPC `EmployeeService`,
  multipart `image` ≤ 5 MB), health. `apps/task-service/src/` — tasks, gRPC-клиент
  сотрудников (`grpc/`), health; `assignedEmployee` — вычисляемая сводка из gRPC, при
  недоступности employee-service чтение деградирует без ошибки. Оба сервиса пишут
  `OutboxEvent` в той же транзакции, что и мутацию, и публикуют события через poller
  (`SKIP LOCKED` + lease).
- `apps/notification-service/src/notifications/` — Kafka consumer, Redis `SET NX`
  идемпотентность, BullMQ с детерминированным `jobId`, retry-топики `*.retry.1..3` и
  `*.dlq`.
- `libs/common/src/` — только переиспользуемая инфраструктура без доменной логики:
  guards, декораторы, фильтры, middleware, config/env validation/Swagger, database
  options, Kafka, outbox, Redis, storage, tracing, metrics, logging, health helpers.
  Unit-тесты (`*.spec.ts`) рядом с кодом.
- `libs/contracts/` — конверт/топики Kafka, helpers retry/DLQ и
  `grpc/employee/employee.proto`. Менять контракты обратно-совместимо (`.v1`).
- `apps/api-gateway/src/` — reverse proxy (`proxy/`), Socket.IO proxy (`socket/`),
  агрегированный Terminus `/health`, `/metrics`, `/`; Swagger проксируется в auth.
- `test/` — только e2e (`*.e2e-spec.ts`) и хелперы (`test/utils/`) против отдельных БД
  `auth_test`, `employee_test`, `task_test` с суффиксом `_test`, сброс таблиц перед
  каждым spec-файлом; gateway e2e проксирует на фейковый upstream.
- ESM + TypeScript: относительные импорты заканчиваются на `.js`, `__dirname` не
  используется (`import.meta.dirname`), вместо `jest` — `vi`. Сборка всех сервисов —
  `npm run build:all` → `dist/apps/<service>/main.js`.
- После изменений API обновлять DTO/response-типы и вызовы во фронтенде, а также
  `backend/SKILL.md` / `frontend/SKILL.md`.

### `frontend/`

- Слои FSD и направление импортов: `app → pages → widgets → features → entities → shared`.
  Импортировать слой выше из нижнего нельзя; `shared` может импортироваться везде.
- `src/app/` — только инициализация: `providers` (QueryClient, AntD ConfigProvider/App),
  `router` (lazy routes + `guards`), глобальные `styles`. Бизнес-логики и запросов здесь нет.
- `src/pages/<page>/index.tsx` — страница-маршрут с именованным экспортом `XxxPage`.
  Тонкая композиция: `PageHeader`, `FilterBar`, `DataTable` (+ колонки в `columns.tsx`),
  модалки в `features/<domain>-form`, `JsonDrawer`. Все страницы подключаются лениво
  в `app/router/index.tsx`.
- `src/widgets/` — крупные самостоятельные блоки (сейчас `app-layout`): навигация, меню,
  выход/refresh токена, отображение роли.
- `src/features/` — пользовательские сценарии: модальные формы CRUD (`product-form`,
  `order-form`, `user-form`, `employee-form`, `task-form`, `department-form`); запросы и
  мутации остаются в `pages`.
- `src/entities/` — доменные модели/состояние: `session` (Zustand store с persist:
  `setSession`, `setUser`, `clear`, helpers для токенов, `usePermissions()`).
- `src/shared/api/` — единственное место сетевых вызовов: `http.ts` (axios, Bearer,
  авто-refresh на 401, single-flight refresh, `rawHttp` для refresh), `endpoints.ts`
  (все методы по доменам, правильная распаковка ответов), `chat-socket.ts` (Socket.IO
  `/chat`: auth callback с актуальным токеном, refresh+reconnect, `sendChatMessage`) и
  `session-bridge.ts` (инверсия зависимости http от entities/session). Компоненты не
  вызывают axios напрямую.
- `src/shared/hooks/` — общие хуки: `useTableState` (пагинация/сортировка), `useEditorModal`
  (состояние CRUD-модалки + Form), `useDetailDrawer`, `useApiMutation` (сообщения
  success/error + инвалидация query-ключей), `useDebouncedValue` (поиск).
- `src/shared/ui/` — переиспользуемые презентационные компоненты: `PageHeader`, `DataTable`,
  `FilterBar`, `FormModal`, `SortControls`, `JsonPreview`, `JsonDrawer`, `StatusTag`,
  `BooleanTag`, `AccessDenied`, `StatCard`, `AuthShell`.
- `src/shared/config/`, `lib/`, `types/` — env-константы, чистые функции
  (`getErrorMessage`, `formatDate`, `formatMoney`, `toDateRangeParams`) и справочники
  (`dictionaries.ts`: опции/статусы/цвета), типы DTO/домена.
- Серверные данные — только TanStack Query, клиентское состояние/сессия — Zustand.
  Ключи запросов `['<resource>', params]`, после мутаций инвалидировать префикс.
- UI — только Ant Design 6 и токены темы; каждая страница начинается с `PageHeader`,
  контент в `Card.page-card`; ошибки через `getErrorMessage` + `App.useApp().message`.
- TypeScript strict: `erasableSyntaxOnly` (без TS `enum`, использовать union types),
  `verbatimModuleSyntax` (типы только `import type`), без неиспользуемых импортов/переменных.
- Тесты — рядом с кодом: `*.spec.ts` / `*.spec.tsx`; общий setup в `src/test/setup.ts`.
  Покрывать критичную логику (utils, session, http refresh, endpoints contract, guards,
  ключевые страницы), а не снапшоты. Подробности — в `frontend/SKILL.md`.

## Скрипты и проверки

```bash
npm run lint       # oxlint backend + frontend
npm test           # unit backend + Vitest frontend
npm run test:e2e   # backend e2e (нужен PostgreSQL и .env)
npm run build      # nest build + tsc -b && vite build
npm run format     # prettier для исходников backend/frontend
```

Проверки перед коммитом/PR:

- frontend-изменения: `npm --prefix frontend run lint`, `npm test` и `npm run build`
  (из `frontend/`) или корневые `npm run lint`, `npm test`, `npm run build`.
- backend-изменения: `npm --prefix backend run lint`, `npm test`; при изменении API,
  БД, транзакций или кэша — `npm --prefix backend run test:e2e`.
- изменения контракта API синхронизировать с `frontend/src/shared/types/api.ts`,
  `frontend/src/shared/api/endpoints.ts`, страницами и документацией `SKILL.md`.
