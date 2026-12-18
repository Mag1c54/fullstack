# Fullstack: NestJS API + React Admin Console

Монорепозиторий из двух независимых npm-пакетов (`backend/` и `frontend/`) и корневого
пакета с общими проверками и git-хуками.

- `backend/` — NestJS 12 API: PostgreSQL + TypeORM, JWT auth/refresh, роли, товары v1/v2,
  заказы с транзакциями, CRM (departments/employees/tasks), real-time чат (Socket.IO),
  Redis, S3, очереди BullMQ, аудит, Swagger, метрики Prometheus/Grafana,
  структурированные логи в Elasticsearch/Kibana, unit и e2e тесты.
- `frontend/` — React 19 + Vite 8 + TypeScript админка/консоль проверки API по FSD:
  Ant Design 6, TanStack Query, Zustand, Axios, Socket.IO client, Vitest + Testing Library.

## Быстрый старт

```bash
# корневые инструменты (husky, lint-staged, prettier)
npm install

# backend
npm --prefix backend install
cd backend
docker compose up -d postgres
cp .env.example .env
npm run db:seed
npm run start:dev        # http://localhost:3000/api/docs

# frontend (в отдельном терминале)
cd frontend
npm install
npm run dev              # http://localhost:5173, прокси /api, /health, /socket.io -> :3000
```

Демо-аккаунты и контракт API описаны в [`frontend/README.md`](./frontend/README.md),
[`frontend/SKILL.md`](./frontend/SKILL.md), [`backend/README.md`](./backend/README.md) и
[`backend/SKILL.md`](./backend/SKILL.md).

## Структура репозитория

```text
.
├── .husky/                  git hooks: pre-commit, commit-msg, pre-push
├── .lintstagedrc.mjs        форматирование и линт только затронутых файлов
├── commitlint.config.mjs    правила conventional commits
├── package.json             корневые scripts: lint / test / build / format
├── AGENTS.md                краткие правила для агентов
├── backend/                 NestJS API (свой package.json, lockfile, node_modules)
│   ├── src/
│   │   ├── app.module.ts    корневой модуль
│   │   ├── bootstrap.ts     prefix/versioning, Swagger, CORS, Helmet, pipes, filters
│   │   ├── main.ts          точка входа
│   │   ├── config/          configuration, env validation, Swagger builder
│   │   ├── common/          decorators, dto, filters, guards, interfaces, middleware, security, utils
│   │   ├── database/seeds/  идемпотентный seed и CLI runner
│   │   ├── auth/            JWT register/login/refresh/logout/me, forgot/reset password
│   │   ├── users/           пользователи, роли, профиль, admin safeguards
│   │   ├── products/        каталог: v1 и v2 контроллеры, DTO, mapper, сущности
│   │   ├── orders/          заказы, позиции, статусы, транзакции и остатки
│   │   ├── departments/     подразделения (CRUD, Redis-кэш)
│   │   ├── employees/       сотрудники, изображения в S3
│   │   ├── tasks/           задачи и назначение сотрудникам, очередь/события
│   │   ├── chat/            чат: REST-история/создание сообщений и Socket.IO gateway
│   │   ├── audit/           запись и чтение audit log
│   │   ├── notifications/   BullMQ workers и обработчики событий задач
│   │   ├── redis/           Redis module/service
│   │   ├── storage/         S3-compatible storage service
│   │   ├── metrics/         Prometheus registry, /metrics and HTTP metrics middleware
│   │   ├── logging/         structured JSON logger and Elasticsearch bulk log sink
│   │   └── health/          проверки зависимостей
│   ├── monitoring/          Prometheus config, Grafana provisioning and dashboard
│   ├── test/                e2e specs, global setup, test app helpers
│   ├── docs/                дополнительные заметки (redis-and-s3.md, monitoring-and-logging.md)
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

- Каждый домен — отдельная папка `src/<domain>/` с `*.module.ts`, контроллером(ами),
  сервисом, сущностями, enum'ами и `dto/`. Контроллеры тонкие: валидация DTO, вызов
  сервиса, аудит важных событий; бизнес-логика и транзакции — в сервисах.
- `src/common/` — только переиспользуемая инфраструктура без доменной логики:
  guard'ы (`JwtAuthGuard`, `RolesGuard`), декораторы (`@Public`, `@Roles`,
  `@CurrentUser`), фильтр ошибок, интерфейсы запроса/пользователя, middleware,
  pagination utils, password service. Сюда же — unit-тесты (`*.spec.ts`) рядом с кодом.
- `src/config/` — конфигурация, валидация env, Swagger builder. Секреты только из env.
- `src/auth/`, `src/users/` — аутентификация, JWT/refresh, роли, профиль; admin не может
  деактивировать себя или оставить систему без активного админа.
- `src/products/`, `src/orders/` — каталог и заказы. v1 отдаёт `{ data, meta }`,
  v2 — `{ items, pagination }` + вычисляемые поля; изменения формы ответа синхронизировать
  с фронтом и `frontend/SKILL.md`. Остатки и статусы заказов менять только в транзакциях.
- `src/departments/`, `src/employees/`, `src/tasks/` — CRM-домены; item-эндпоинты отдают
  сырые сущности (без `{ data }`), списки — `{ items, meta }`. Загрузка изображения
  сотрудника — multipart с полем `image` (jpeg/png/webp/gif ≤ 5 MB).
- `src/chat/` — real-time чат: сущность `ChatMessage` (`chat_messages`), REST
  `GET/POST /api/v1/chat/messages` в формате `{ data, meta }` / `{ data }` и Socket.IO
  gateway (`/chat`, path `/socket.io`). Handshake проверяет JWT access token и активность
  пользователя; при истечении токена сокет отключается, отправка перепроверяет пользователя.
  События: `message:send` (ack), `message:new`, `presence:online`, `typing`/`typing:update`.
  CORS сокетов задаётся `ConfiguredSocketIoAdapter` из `src/common/adapters/`.
- `src/audit/` — запись важных событий; ошибки аудита не должны ломать бизнес-операцию.
- `src/redis/`, `src/storage/`, `src/notifications/` — инфраструктурные интеграции:
  Redis-кэш доменов, S3-совместимое хранилище, BullMQ-очереди и события задач.
- `src/health/` — health-эндпоинты и проверки зависимостей; `/` и `/health`
  version-neutral (`/api/health/redis` только вне production).
- `src/database/seeds/` — идемпотентный seed и отдельный CLI runner.
- `test/` — только e2e (`*.e2e-spec.ts`) и хелперы (`test/utils/`), отдельная БД с
  суффиксом `_test`, сброс таблиц перед каждым spec-файлом. Unit-тесты — `*.spec.ts`
  рядом с кодом.
- ESM + TypeScript: относительные импорты заканчиваются на `.js`, `__dirname` не
  используется (`import.meta.dirname`), вместо `jest` — `vi`.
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
