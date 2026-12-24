# Backend SKILL — контракт для frontend-консоли

Документ для агентов, меняющих backend API, которое потребляет `frontend/`
(React-консоль проверки эндпоинтов). Основные правила NestJS — в `backend/AGENTS.md`.

## Базовое

- Базовый URL: `http://localhost:3010` (API Gateway), префикс `/api`, версия в пути:
  `/api/v1/...`, `/api/v2/...`.
- Gateway проксирует домены на независимые сервисы (`auth-service` `:3003`,
  `employee-service` `:3002` (gRPC `:50051`), `task-service` `:3004`,
  `notification-service` `:3005`),
  передаёт body/status/заголовки downstream без изменений (включая `401`/`409`),
  возвращает `502` только при сетевой ошибке до сервиса. `X-Trace-Id`/`X-Request-Id`
  проходят через HTTP → gRPC → Outbox → Kafka → BullMQ. Клиентские `x-user-*` и
  `x-internal-token` затираются; gateway сам проверяет JWT и прокидывает identity и
  внутренний токен в доверенных заголовках.
- Version-neutral на gateway: `GET /` (метаданные и адреса сервисов), `GET /health`
  (агрегированный Terminus: `200`/`503`, карта `services`), `GET /metrics` (Prometheus,
  без авторизации/префикса/троттлинга). Swagger UI и `/api/docs-json` проксируются в
  `auth-service`; у каждого сервиса есть собственный `/health`.
- Auth: `Authorization: Bearer <accessToken>`.
  `POST /api/v1/auth/login|register|refresh` → `{ accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user }`.
  `POST /api/v1/auth/logout` (JWT) отзывает refresh-токен.
  `POST /api/v1/auth/forgot-password` и `reset-password` ограничены 10 запросами за 15 минут на IP;
  код сброса живёт 10 минут и аннулируется после 5 неверных попыток; `devCode` возвращается только в development/test.
- Ошибки единые: `{ statusCode, error, message: string | string[], path, method, timestamp, requestId, traceId }`.
- CORS: `CORS_ORIGIN` (в dev `*` или `http://localhost:5173`). При `*` credentials отключены; для явного allow-list — включены. Vite проксирует `/api`, `/health` и `/socket.io` (WebSocket) на `:3010`.
- Real-time: Socket.IO namespace `/chat`, path `/socket.io` (gateway проксирует polling и WebSocket upgrade в `auth-service`). Handshake: `auth: { token: <accessToken> }` (или `Authorization: Bearer <token>`). Токен проверяется JWT + активность пользователя; при истечении токена сокет принудительно отключается, деактивированный пользователь теряет доступ. CORS сокетов использует тот же `CORS_ORIGIN`.
- Межсервисное взаимодействие: `task-service` валидирует/обогащает назначенного сотрудника через gRPC `EmployeeService` (`libs/contracts/grpc/employee/employee.proto`, metadata `x-internal-token` + `x-trace-id`, deadline `2000ms`); `NOT_FOUND → 404`, `DEADLINE_EXCEEDED`/`UNAVAILABLE → 503`, прочие ошибки → `502`. Ответы задач содержат вычисляемое поле `assignedEmployee` (сводка сотрудника), если сотрудник найден; при недоступности employee-service чтение деградирует без ошибки.
- События: `employee-service` и `task-service` пишут `OutboxEvent` в транзакции с мутацией и публикуют в Kafka версионированные топики `employee.created|updated|deleted.v1` и `task.created|updated|deleted.v1` (плюс `*.retry.1..3` и `*.dlq`, 3 партиции; автосоздание топиков в Kafka выключено).
  Outbox-поллер забирает строки с блокировкой `pessimistic_write` + `SKIP LOCKED` и сортировкой по `"createdAt"`. Конверт: `{ eventId, eventType, version, occurredAt, traceId, payload }`.
- Уведомления: `notification-service` читает base/retry/DLQ топики, дедуплицирует через Redis `SET NX` (`notification:event:<eventId>`), ставит BullMQ job с детерминированным `jobId = notification-event-<eventType>-<eventId>`; ошибки доставки уходят в `retry.1..3` с задержками, после исчерпания — в `*.dlq` с записью в Redis `notification:dlq:<eventId>` (причина ошибки сохраняется, повторное чтение DLQ её не перезаписывает) и логом.

## Обёртки ответов (важно для фронта!)

| Контроллер                                                      | List                    | Item / mutation                                     |
| --------------------------------------------------------------- | ----------------------- | --------------------------------------------------- |
| `users`, `products v1`, `orders`, `audit-logs`, `chat/messages` | `{ data, meta }`        | `{ data }`                                          |
| `products v2`                                                   | `{ items, pagination }` | `{ item }`                                          |
| `auth/me`                                                       | —                       | `{ data }`                                          |
| `departments`, `employees`, `tasks`                             | `{ items, meta }`       | **сырой объект/массив без обёртки**                 |
| `employees/:id/image` POST/DELETE                               | —                       | `{ employee, image }` / `{ employee, image: null }` |
| `tasks` DELETE, `employees` DELETE                              | —                       | `{ deleted: true, id }`                             |
| `auth/forgot-password`                                          | —                       | `{ message, devCode? }` (код в development/test)    |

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
- Docker Compose (`backend/docker-compose.yml`): сервисы `api-gateway`, `auth-service`,
  `employee-service`, `task-service`, `notification-service` (только gateway публикует
  `3010`), `postgres` (БД `auth_db`, `employee_db`, `task_db`), `redis`,
  `zookeeper`, `kafka` + `kafka-init`, Kafka UI `:8080` (cluster `local`,
  `kafka:29092`), Prometheus `:9090` (target
  `api-gateway:3010`), Grafana `:3001` (`admin`/`admin`, provisioned datasource
  `http://prometheus:9090` и dashboard `NestJS Overview`), Elasticsearch `:9200`,
  Kibana `:5601`. Подробнее — `backend/docs/monitoring-and-logging.md`. В Compose для
  сервисов заданы `ELASTICSEARCH_URL=http://elasticsearch:9200` и
  `ELASTICSEARCH_ENABLED=true`; пустой `ELASTICSEARCH_URL` или `ELASTICSEARCH_ENABLED=false`
  отключает отправку логов, не ломая приложение.
- Kafka UI: `http://localhost:8080` (cluster `local`, bootstrap `kafka:29092` внутри
  Compose), топики `employee.*.v1`, `task.*.v1`, `*.retry.1..3`, `*.dlq`, сообщения и
  consumer groups. Для сервисов, запущенных на хосте, в `backend/.env` должно быть
  `KAFKA_ENABLED=true` и `KAFKA_BROKERS=localhost:9092`, иначе Kafka-продюсер/консьюмер
  отключены и outbox не публикуется.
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

- `apps/api-gateway/` — публичный HTTP-вход: reverse proxy (`proxy/`), Socket.IO proxy
  (`socket/`), агрегированный `/health`, `/metrics`, `/`; Swagger проксируется в auth.
- `apps/auth-service/src/<domain>/` — auth, users, products, orders, chat, audit, health,
  database/seeds; `auth-service` хранит `auth_db` и остаётся владельцем Swagger-документации.
- `apps/employee-service/src/<domain>/` — departments, employees (HTTP + gRPC
  `EmployeeService`), health; БД `employee_db`; outbox-события сотрудников.
- `apps/task-service/src/<domain>/` — tasks, gRPC-клиент сотрудников (`grpc/`), health;
  БД `task_db`; outbox-события задач.
- `apps/notification-service/src/notifications/` — Kafka consumer, BullMQ processor,
  идемпотентность/ретраи/DLQ, health; своего REST API домена нет.
- `libs/common/src/` — guards, decorators, filters, middleware, adapters (Socket.IO CORS),
  config/env validation/Swagger, database options, kafka, outbox, redis, storage, tracing,
  metrics, logging, health helpers; unit-тесты `*.spec.ts` рядом. Доменной логики здесь нет.
- `libs/contracts/` — конверт событий, список топиков/retry/DLQ helpers и
  `grpc/employee/employee.proto`.
- В каждом сервисе: `app.module.ts`, `main.ts`, `health/`, тонкие контроллеры; бизнес-логика
  и транзакции в сервисах. WebSocket-шлюз чата (`auth-service/src/chat/chat.gateway.ts`)
  аутентифицирует сокет в `afterInit` через `server.use(...)` и не полагается на глобальный
  HTTP `JwtAuthGuard` (класс помечен `@Public()` и `@SkipThrottle()`, проверка токена/пользователя — своя).
- `scripts/write-entry.mjs` — после `nest build` пишет `dist/apps/<service>/main.js`
  (точка входа для `node --env-file .env dist/apps/<service>/main.js`).
- `docker/postgres/init/`, `docker/kafka/create-topics.sh` — создание БД и топиков.
- `monitoring/` — конфиг Prometheus и provisioning/dashboard Grafana (монтируются в Compose).
- `test/` — e2e (`*.e2e-spec.ts`) против отдельных БД `auth_test`, `employee_test`,
  `task_test`; gateway e2e проксирует на фейковый upstream.
- `docs/` — заметки по интеграциям (`redis-and-s3.md`, `monitoring-and-logging.md`).
- Подробные правила по папкам всего репозитория — в корневом `README.md`/`AGENTS.md`.

## Проверка

- Swagger: `http://localhost:3010/api/docs`, OpenAPI JSON: `http://localhost:3010/api/docs-json`.
- Сборка всех сервисов: `npm run build:all` (или `build:gateway|auth|employee|task|notification`),
  результат — `dist/apps/<service>/main.js`.
- Unit: `npm test` из `backend/`; e2e: `npm run test:e2e`; lint: `npm run lint`.
- В корне репозитория настроены husky-хуки: `pre-commit` запускает lint-staged (Prettier +
  oxlint для затронутых пакетов), `commit-msg` проверяет Conventional Commits через
  commitlint, `pre-push` — `npm test` (unit backend + frontend).
- Изменения API синхронизировать с `frontend/src/shared/types/api.ts`,
  `frontend/src/shared/api/endpoints.ts`, страницами и обоими `SKILL.md`.
