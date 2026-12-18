# Backend SKILL — контракт для frontend-консоли

Документ для агентов, меняющих backend API, которое потребляет `frontend/`
(React-консоль проверки эндпоинтов). Основные правила NestJS — в `backend/AGENTS.md`.

## Базовое

- Базовый URL: `http://localhost:3000`, префикс `/api`, версия в пути: `/api/v1/...`, `/api/v2/...`.
- Version-neutral: `GET /` (метаданные сервиса), `GET /health` (БД/Redis/S3) и
  `GET /metrics` (Prometheus, без авторизации/префикса/троттлинга).
- Auth: `Authorization: Bearer <accessToken>`.
  `POST /api/v1/auth/login|register|refresh` → `{ accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user }`.
  `POST /api/v1/auth/logout` (JWT) отзывает refresh-токен.
- Ошибки единые: `{ statusCode, error, message: string | string[], path, method, timestamp, requestId }`.
- CORS: `CORS_ORIGIN` (в dev `*` или `http://localhost:5173`). Vite проксирует `/api`, `/health` и `/socket.io` (WebSocket) на `:3000`.
- Real-time: Socket.IO namespace `/chat`, path `/socket.io`. Handshake: `auth: { token: <accessToken> }` (или `Authorization: Bearer <token>`). Токен проверяется JWT + активность пользователя; при истечении токена сокет принудительно отключается, деактивированный пользователь теряет доступ. CORS сокетов использует тот же `CORS_ORIGIN`.

## Обёртки ответов (важно для фронта!)

| Контроллер                                                      | List                    | Item / mutation                                     |
| --------------------------------------------------------------- | ----------------------- | --------------------------------------------------- |
| `users`, `products v1`, `orders`, `audit-logs`, `chat/messages` | `{ data, meta }`        | `{ data }`                                          |
| `products v2`                                                   | `{ items, pagination }` | `{ item }`                                          |
| `auth/me`                                                       | —                       | `{ data }`                                          |
| `departments`, `employees`, `tasks`                             | `{ items, meta }`       | **сырой объект/массив без обёртки**                 |
| `employees/:id/image` POST/DELETE                               | —                       | `{ employee, image }` / `{ employee, image: null }` |
| `tasks` DELETE, `employees` DELETE                              | —                       | `{ deleted: true, id }`                             |
| `auth/forgot-password`                                          | —                       | `{ message, code? }` (код в dev)                    |

Если меняешь форму ответа или путь — **обязательно обнови**:

- `frontend/src/shared/types/api.ts` (DTO/response-типы),
- `frontend/src/shared/api/endpoints.ts` (вызовы),
- соответствующую страницу `frontend/src/pages/<domain>/index.tsx`,
- `frontend/SKILL.md` (раздел «Форматы ответов backend»).

## Мониторинг и логи (ops)

- `GET /metrics` отдаёт `text/plain` в формате Prometheus: стандартные метрики Node.js
  (`process_*`, `nodejs_*`) и HTTP-метрики `http_requests_total`,
  `http_request_duration_seconds`, `http_request_errors_total` (`error_type` = `4xx`/`5xx`),
  `http_requests_in_flight`, `app_uptime_seconds`. Label `route` — шаблон маршрута, не
  конкретный URL.
- Логи структурированные JSON: `timestamp`/`@timestamp`, `level`, `service`, `context`,
  `event`, произвольные поля (`requestId`, `employeeId`, ...). Пишутся в stdout/stderr и
  best-effort отправляются батчами в Elasticsearch (индекс `nestjs-logs` по умолчанию).
- Docker Compose (`backend/docker-compose.yml`): Prometheus `:9090` (target `nestjs:3000`),
  Grafana `:3001` (`admin`/`admin`, provisioned datasource `http://prometheus:9090` и
  dashboard `NestJS Overview`), Elasticsearch `:9200`, Kibana `:5601`. Подробнее —
  `backend/docs/monitoring-and-logging.md`. Для `nestjs` внутри Compose задан
  `ELASTICSEARCH_URL=http://elasticsearch:9200`; пустой `ELASTICSEARCH_URL` отключает
  отправку логов, не ломая приложение.
- Kibana: Data View `nestjs-logs`, time field `timestamp` или `@timestamp`; запросы
  `event: employee.created`, `level: error`, `event: http.error`.

## Роли и ограничения

- `admin`: users CRUD, audit-logs, удаление departments/employees/tasks.
- `admin`, `manager`: products CRUD (v1/v2), orders status, departments/employees/tasks create/update,
  загрузка изображения сотрудника.
- `user`: свои заказы, профиль; products list/get — публично.
- `admin`, `manager`, `user`: chat history, отправка сообщений и Socket.IO `/chat` (только активные пользователи).
- Нельзя деактивировать себя и оставить систему без активного админа.
- Статусы заказов: `pending → paid → shipped → delivered`; `pending|paid → cancelled`.

## Особенности домена, которые уже учтены на фронте

- Категории продуктов: `electronics | books | home | sports | other`.
- `Product v2` добавляет `inStock`, `priceFormatted`, `categoryLabel`.
- Заказ (`Order`) содержит `items[]` с `productName`, `productSku`, `unitPrice`, `quantity`.
- Upload изображения сотрудника: multipart, поле **`image`** (jpeg/png/webp/gif ≤ 5MB).
- `departments`, `employees`, `tasks` кэшируются в Redis; мутации инвалидируют кэш.
- `GET /api/v1/health/redis` доступен только вне production.
- Chat:
  - `GET /api/v1/chat/messages?page&limit` (JWT) → `{ data, meta }`, сообщения от новых к старым, `author: { id, name, email, role, isActive, createdAt, updatedAt }` (без `passwordHash`).
  - `POST /api/v1/chat/messages` (JWT) body `{ content }` (trim, 1..2000 символов) → `{ data: ChatMessage }` и broadcast `message:new` в `/chat`.
  - Клиент → сервер: `message:send` `{ content }` с ack `{ ok: true, data: ChatMessage } | { ok: false, error: string }`; `typing` `{ isTyping: boolean }`.
  - Сервер → клиент: `message:new` `{ data: ChatMessage }`, `presence:online` `{ data: ChatUser[] }`, `typing:update` `{ data: { user: ChatUser, isTyping: boolean } }`, где `ChatUser = { id, name, email, role }`.
  - Сообщения хранятся в `chat_messages`; presence/typing — in-memory на инстанс (без Redis-адаптера Socket.IO).

## Структура

- `src/<domain>/` — один NestJS-модуль на домен: контроллеры, сервисы, сущности, `dto/`,
  enum'ы. Бизнес-логика/транзакции — в сервисах; контроллеры тонкие. WebSocket-шлюзы
  (`chat/chat.gateway.ts`) аутентифицируют сокет в `afterInit` через `server.use(...)` и
  не полагаются на глобальный HTTP `JwtAuthGuard` (класс помечен `@Public()` и
  `@SkipThrottle()`, проверка токена/пользователя — своя).
- `src/common/` — guards, decorators, filters, middleware, adapters (Socket.IO CORS),
  pagination/security/utils без доменной логики; unit-тесты `*.spec.ts` рядом.
- `src/config/` — конфигурация, env validation, Swagger; `src/database/seeds/` — seed.
- `src/metrics/` — `MetricsModule`, `MetricsService`, `/metrics` controller и middleware
  HTTP-метрик; `src/logging/` — `StructuredLogger` и `ElasticsearchLogSink`.
- `monitoring/` — конфиг Prometheus и provisioning/dashboard Grafana (монтируются в Compose).
- `test/` — e2e (`*.e2e-spec.ts`) против отдельной БД `*_test`.
- `docs/` — заметки по интеграциям (`redis-and-s3.md`, `monitoring-and-logging.md`).
- Подробные правила по папкам всего репозитория — в корневом `README.md`/`AGENTS.md`.

## Проверка

- Swagger: `http://localhost:3000/api/docs`, OpenAPI JSON: `/api/docs-json`.
- Unit: `npm test` из `backend/`; e2e: `npm run test:e2e`; lint: `npm run lint`.
- В корне репозитория настроены husky-хуки: `pre-commit` запускает lint-staged (Prettier +
  oxlint для затронутых пакетов), `commit-msg` проверяет Conventional Commits через
  commitlint, `pre-push` — `npm test` (unit backend + frontend).
- Изменения API синхронизировать с `frontend/src/shared/types/api.ts`,
  `frontend/src/shared/api/endpoints.ts`, страницами и обоими `SKILL.md`.
