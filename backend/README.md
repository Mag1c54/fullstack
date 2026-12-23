# Fullstack API (NestJS Microservices Monorepo)

NestJS 12 monorepo behind a single API Gateway. It exposes the existing e-commerce
API (users, products, orders, audit logs, real-time chat) plus CRM domains
(departments, employees, tasks) and asynchronous notifications. The public HTTP
contract is unchanged for frontend clients: JWT authentication, role-based access
control, API versioning, pagination/filtering/sorting/search, transactional writes,
structured logging, a unified error format and OpenAPI documentation.

## Services and ports

| Service                | HTTP port(s)         | Database / dependencies         | Responsibilities                                                                                                             |
| ---------------------- | -------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `api-gateway`          | `3010`               | —                               | Public entry point: reverse proxy, JWT identity forwarding, Socket.IO proxy, aggregated `/health`, `/metrics`, Swagger proxy |
| `auth-service`         | `3003`               | `auth_db`, Redis, S3            | Auth/JWT/refresh, users, audit, products v1/v2, orders, chat (REST + Socket.IO), seeds, Swagger                              |
| `employee-service`     | `3002`, gRPC `50051` | `employee_db`, Redis, S3, Kafka | Departments, employees, image upload, outbox events, gRPC `EmployeeService`                                                  |
| `task-service`         | `3004`               | `task_db`, Redis, Kafka         | Tasks, assignee validation/enrichment via gRPC, transactional outbox events                                                  |
| `notification-service` | `3005`               | Redis, Kafka, BullMQ            | Kafka event consumers, idempotency, BullMQ delivery, retry topics and DLQ                                                    |

Infrastructure in Compose: PostgreSQL `5432` (creates `auth_db`, `employee_db`,
`task_db` via `docker/postgres/init/01-create-databases.sql`), Redis `6379`
(`volatile-lru`), Zookeeper `2181`, Kafka `9092` and one-shot `kafka-init` that
creates all versioned topics before services start, plus Kafka UI on `8080`
(`kafbat/kafka-ui`, cluster `local` → `kafka:29092`).

## How services communicate

- **Gateway → services**: `@nestjs/axios` reverse proxy forwards method, path, query,
  body and response status/headers unchanged (`401`, `409`, etc. pass through
  untouched; `502` is returned only on a network failure). The gateway strips
  spoofed `x-user-*`, `x-internal-token` and hop-by-hop headers, verifies the JWT
  bearer token and injects `X-User-Id`, `X-User-Role`, `X-User-Email`,
  `X-User-Name` and `X-Internal-Token`. Socket.IO (`/socket.io`) and `/api/docs*`
  are also proxied.
- **Internal auth**: domain services trust `x-internal-token` + `x-user-*` headers
  from the gateway, and validate `INTERNAL_API_KEY`; internal gRPC calls also send
  `x-internal-token`.
- **gRPC**: contract in `libs/contracts/grpc/employee/employee.proto`. `task-service`
  calls `employee-service` with metadata (`x-internal-token`, `x-trace-id`) and a
  `2000ms` deadline. `NOT_FOUND → 404`, `DEADLINE_EXCEEDED`/`UNAVAILABLE → 503`, other
  errors → `502`. Tasks persist scalar `assignedEmployeeId` and enrich API responses
  with a non-persisted `assignedEmployee` summary; read enrichment degrades gracefully.
- **Transactional outbox**: `employee-service` and `task-service` write an
  `OutboxEvent` in the same database transaction as the domain mutation. The poller
  locks rows with `pessimistic_write` + `SKIP LOCKED`, filters by
  `published = false`, lease (`"processingUntil"`) and `"nextAttemptAt"` using
  quoted camelCase columns and the `idx_outbox_pending` index, then publishes to
  Kafka with retry/backoff on failure.
- **Kafka topics**: `employee.created.v1`, `employee.updated.v1`,
  `employee.deleted.v1`, `task.created.v1`, `task.updated.v1`, `task.deleted.v1`.
  For every base topic `kafka-init` creates `*.retry.1`, `*.retry.2`, `*.retry.3`
  and `*.dlq` (3 partitions each); automatic broker topic creation is disabled.
  Events use the envelope `{ eventId, eventType, version, occurredAt, traceId, payload }`.
  The Kafka producer uses GZIP compression, `acks=-1` and idempotent delivery.
- **Notifications**: `notification-service` consumes all base/retry/DLQ topics,
  deduplicates with atomic Redis `SET NX` (`notification:event:<eventId>`, 24h TTL)
  and enqueues BullMQ jobs with deterministic id
  `notification-event-<eventType>-<eventId>`. Failed jobs are routed to
  `*.retry.1..3` with configured delays and, after exhaustion, to `*.dlq`; DLQ
  records are stored in Redis (`notification:dlq:<eventId>`) with the failure reason
  preserved and logged.
- **Tracing**: `X-Trace-Id`/`X-Request-Id` are accepted or generated at the gateway
  and propagated through HTTP, gRPC metadata, outbox rows, Kafka headers and BullMQ
  job payloads.

## Stack

- NestJS 12 monorepo (ESM), TypeScript, `nest-cli.json` projects per service
- PostgreSQL 16 + TypeORM 1.x (database per stateful service)
- `@nestjs/jwt`, `bcryptjs`, `class-validator`, `class-transformer`
- `@nestjs/swagger` (OpenAPI 3), `helmet`, `@nestjs/throttler`, `@nestjs/terminus`
- gRPC (`@grpc/grpc-js` + `@grpc/proto-loader`), Kafka (`kafkajs`), BullMQ + Redis, S3
- `@nestjs/websockets` + Socket.IO (`/chat` namespace, JWT handshake auth)
- `prom-client` + Prometheus/Grafana and structured JSON logs shipped to Elasticsearch/Kibana
- Vitest + Supertest + `socket.io-client` for unit and e2e tests

## Getting started

```bash
cd backend
npm install

# Start infrastructure (PostgreSQL, Redis, Kafka + topic init)
docker compose up -d postgres redis kafka kafka-init

# Load the environment
cp .env.example .env   # DB_HOST is localhost for running outside Docker

# Build all five services (dist/apps/<service>/main.js)
npm run build:all

# Create the schema and seed auth data
npm run db:seed

# Run each service in its own terminal
npm run start:auth
npm run start:employee
npm run start:task
npm run start:notification
npm run start:gateway   # http://localhost:3010/api/docs
```

The public API listens on `http://localhost:3010` (API Gateway). When you run the
whole stack with `docker compose up --build`, each container runs its own service
from the same multi-stage `Dockerfile` and only the gateway publishes port `3010`.

> `docker compose up` exposes PostgreSQL on `5432`, Redis on `6379`, Kafka on `9092`,
> Kafka UI on `8080`, pgAdmin on `5050`, Prometheus on `9090`, Grafana on `3001`,
> Elasticsearch on `9200` and Kibana on `5601`. See
> [`docs/monitoring-and-logging.md`](./docs/monitoring-and-logging.md) for the monitoring
> and logging setup.

### Seeded accounts

| Role    | Email                   | Password      |
| ------- | ----------------------- | ------------- |
| Admin   | `admin@example.com`     | `Admin123!`   |
| Manager | `manager@example.com`   | `Manager123!` |
| User    | `user@example.com`      | `User123!`    |
| User    | `customer2@example.com` | `User123!`    |

Seeding also creates 15 products across five categories and two demo orders for
`user@example.com`. The seed is idempotent: running it again updates the same records.

### Environment variables

All variables live in `backend/.env` (there are no per-service `.env` files; Compose
uses `env_file: .env`).

| Variable                                 | Default                                             | Purpose                                              |
| ---------------------------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| `PORT`                                   | `3010`                                              | Gateway HTTP port                                    |
| `API_GATEWAY_PORT`                       | `3010`                                              | API Gateway port                                     |
| `AUTH_SERVICE_PORT`                      | `3003`                                              | Auth service HTTP port                               |
| `EMPLOYEE_SERVICE_PORT`                  | `3002`                                              | Employee service HTTP port                           |
| `TASK_SERVICE_PORT`                      | `3004`                                              | Task service HTTP port                               |
| `NOTIFICATION_SERVICE_PORT`              | `3005`                                              | Notification service HTTP port                       |
| `EMPLOYEE_GRPC_PORT`                     | `50051`                                             | Employee gRPC server port                            |
| `AUTH_SERVICE_URL`                       | `http://localhost:3003`                             | Gateway → auth service                               |
| `EMPLOYEE_SERVICE_URL`                   | `http://localhost:3002`                             | Gateway → employee service                           |
| `TASK_SERVICE_URL`                       | `http://localhost:3004`                             | Gateway → task service                               |
| `NOTIFICATION_SERVICE_URL`               | `http://localhost:3005`                             | Gateway → notification service                       |
| `EMPLOYEE_GRPC_URL`                      | `localhost:50051`                                   | Task service → employee gRPC                         |
| `EMPLOYEE_GRPC_DEADLINE_MS`              | `2000`                                              | gRPC deadline for employee calls                     |
| `PROXY_REQUEST_TIMEOUT_MS`               | `5000`                                              | Gateway upstream timeout                             |
| `INTERNAL_API_KEY`                       | change-me string                                    | Shared service-to-service and gRPC internal token    |
| `DB_HOST`                                | `localhost`                                         | PostgreSQL host (`postgres` inside Compose)          |
| `DB_PORT`                                | `5432`                                              | PostgreSQL port                                      |
| `DB_USERNAME`                            | `postgres`                                          | Database user                                        |
| `DB_PASSWORD`                            | `change_me` (example)                               | Database password                                    |
| `DB_DATABASE`                            | `auth_db`                                           | Fallback database name                               |
| `AUTH_DB_DATABASE`                       | `auth_db`                                           | Auth service database                                |
| `EMPLOYEE_DB_DATABASE`                   | `employee_db`                                       | Employee service database                            |
| `TASK_DB_DATABASE`                       | `task_db`                                           | Task service database                                |
| `DB_SYNCHRONIZE`                         | `true` in dev                                       | Let TypeORM create/update the schema                 |
| `DB_LOGGING`                             | `false`                                             | Log SQL queries                                      |
| `DB_POOL_MAX`                            | `20`                                                | Connection pool size per service                     |
| `DB_IDLE_TIMEOUT_MS`                     | `30000`                                             | Idle connection timeout                              |
| `JWT_SECRET`                             | — (required)                                        | JWT signing secret, at least 16 characters           |
| `JWT_EXPIRES_IN_SECONDS`                 | `3600`                                              | Access token lifetime                                |
| `JWT_REFRESH_EXPIRES_IN_SECONDS`         | `604800`                                            | Refresh token lifetime                               |
| `CORS_ORIGIN`                            | `*`                                                 | Comma-separated allowed origins                      |
| `API_DOCS_PATH`                          | `api/docs`                                          | Swagger UI path                                      |
| `LOG_REQUESTS`                           | `true`                                              | Structured access logs                               |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_DB` | `localhost` / `6379` / `0`                          | Redis connection (cache, rate limits, idempotency)   |
| `KAFKA_ENABLED`                          | `true` (example / Compose)                          | Enable Kafka producer/consumers                      |
| `KAFKA_BROKERS`                          | `localhost:9092`                                    | Comma-separated Kafka brokers                        |
| `KAFKA_CLIENT_ID` / `KAFKA_GROUP_ID`     | `fullstack-service` / `notification-service`        | Kafka client/group identifiers                       |
| `OUTBOX_ENABLED`                         | `true`                                              | Run outbox pollers in employee/task services         |
| `OUTBOX_POLL_INTERVAL_MS`                | `500`                                               | Outbox poll interval                                 |
| `OUTBOX_BATCH_SIZE`                      | `20`                                                | Max outbox rows per poll                             |
| `OUTBOX_LEASE_MS`                        | `30000`                                             | Outbox processing lease                              |
| `NOTIFICATION_RETRY_DELAYS_MS`           | `1000,5000,15000`                                   | Delays for retry.1, retry.2, retry.3                 |
| `NOTIFICATION_IDEMPOTENCY_TTL_SECONDS`   | `86400`                                             | Redis idempotency TTL                                |
| `ELASTICSEARCH_URL`                      | `http://localhost:9200` (example; empty disables)   | Elasticsearch base URL for log shipping              |
| `ELASTICSEARCH_INDEX`                    | `nestjs-logs`                                       | Elasticsearch index for structured logs              |
| `ELASTICSEARCH_ENABLED`                  | `true` (example / Compose; default when URL is set) | Explicitly enable/disable Elasticsearch log shipping |
| `ELASTICSEARCH_FLUSH_INTERVAL_MS`        | `1000`                                              | Log batch flush interval                             |
| `ELASTICSEARCH_BATCH_SIZE`               | `100`                                               | Max log records per Elasticsearch bulk request       |
| `THROTTLE_TTL_MS`                        | `60000`                                             | Rate-limit window                                    |
| `THROTTLE_LIMIT`                         | `100`                                               | Requests per window per IP                           |
| `APP_NAME`                               | `Fullstack API`                                     | Service name shown in `/`                            |

Database variables are required only for the DB-backed services (`auth-service`,
`employee-service`, `task-service`); `api-gateway` and `notification-service` do not
connect to PostgreSQL. `DB_SYNCHRONIZE=true` is convenient for development and tests.
Use migrations and `DB_SYNCHRONIZE=false` in production.

`KAFKA_ENABLED=false` disables Kafka producer/consumers (services still start and log
`Kafka is disabled`, but outbox rows are not published); Compose forces it to `true`.

## Project structure

```text
nest-cli.json              NestJS monorepo projects for apps/* and libs/*
scripts/write-entry.mjs    writes dist/apps/<service>/main.js launcher after nest build
apps/
  api-gateway/src/
    main.ts, app.module.ts, app.controller.ts
    proxy/                 reverse proxy controller/service, header/JWT handling, routing
    socket/                Socket.IO HTTP polling + WebSocket upgrade proxy
    health/                aggregated Terminus health check
  auth-service/src/
    app.module.ts, main.ts, health/
    auth/, users/, products/, orders/, chat/, audit/
    database/seeds/        idempotent seed service and CLI runner
  employee-service/src/
    app.module.ts, main.ts, health/
    departments/           CRUD with Redis cache invalidation
    employees/             CRUD, S3 images, HTTP + gRPC controller (EmployeeService)
  task-service/src/
    app.module.ts, main.ts, health/, grpc/
    tasks/                 CRUD, gRPC assignee validation/enrichment, outbox events
  notification-service/src/
    app.module.ts, main.ts, health/, notifications/
                           Kafka consumers, idempotency, BullMQ processor, retries/DLQ
libs/
  common/src/
    bootstrap/             configure-app, shared middleware
    common/                decorators, dto, filters, guards, adapters, interfaces, security, utils
    config/                typed configuration, env validation, Swagger builder
    database/              per-service TypeORM options with pool settings
    health/, outbox/, kafka/, logging/, metrics/, redis/, storage/, tracing/
  contracts/
    src/index.ts           event envelope, topic names, retry/DLQ helpers
    grpc/employee/employee.proto
docker/
  postgres/init/           creates auth_db, employee_db, task_db
  kafka/create-topics.sh   creates versioned topics, retry.1..3 and .dlq
monitoring/                Prometheus scrape config and Grafana provisioning/dashboard
test/                      e2e specs, global setup, test app helpers
docs/                      redis-and-s3 and monitoring-and-logging integration notes
.agents/, .claude/         reference NestJS agent skills (not runtime code)
```

Folder rules:

- **`apps/<service>/src/<domain>/`** — one NestJS module per domain (`*.module.ts`,
  controllers, services, entities, enums, DTOs in `dto/`). Controllers stay thin
  (validation, role checks, audit calls); business logic, transactions and outbox writes
  live in services. Keep relative ESM imports ending in `.js`, never `jest`.
- **`libs/common/src/`** — shared infrastructure only (guards, decorators, filters,
  middleware, config, database options, Kafka/outbox/Redis/storage, tracing, metrics,
  logging, health helpers), no domain business logic; unit tests sit beside code as
  `*.spec.ts`.
- **`libs/contracts/`** — shared event contracts, topic/retry helpers and the employee
  gRPC proto. Any proto/topic change must stay backward-compatible (`.v1` topics) and be
  synced across services.
- **`apps/auth-service/src/database/seeds/`** — idempotent seed data and standalone CLI
  runner (`npm run db:seed`).
- **`test/`** — e2e specs (`*.e2e-spec.ts`) and helpers only; dedicated databases
  `auth_test`, `employee_test`, `task_test` ending in `_test`, schema built once and
  tables truncated before each spec file.
- **Builds** — `npm run build:gateway`, `build:auth`, `build:employee`, `build:task`,
  `build:notification`, or `build:all`; output entrypoints are
  `dist/apps/<service>/main.js`.
- **API response contracts** — `users`/`products v1`/`orders`/`audit-logs`/`chat/messages`
  use `{ data, meta }` for lists and `{ data }` for items; `products v2` uses
  `{ items, pagination }` / `{ item }`; `departments`/`employees`/`tasks` return
  `{ items, meta }` for lists and raw entities for items; employee image upload is
  multipart with field `image`. Tasks include a computed `assignedEmployee` summary when
  the assignee exists. Any change here must be synced with
  `frontend/src/shared/types/api.ts`, `frontend/src/shared/api/endpoints.ts`, the affected
  pages, and both `SKILL.md` files.
- **Tests** — new behavior gets focused tests: unit spec beside the code or e2e when API /
  DB / transaction behavior changes. Root git hooks live in `.husky/`: `pre-commit` runs
  lint-staged (Prettier + `oxlint` for touched projects), `pre-push` runs `npm test`.

## API

Base URL: `http://localhost:3010` (API Gateway). Domain services also expose their
own HTTP ports for direct internal access/debugging, but clients and Vite should use
the gateway.

### Gateway routing

| Public path / protocol                                                                                                                                                              | Target service         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `/api/v1/auth/*`, `/api/v1/users/*`, `/api/v1/audit-logs/*`, `/api/v1/products/*`, `/api/v2/products/*`, `/api/v1/orders/*`, `/api/v1/chat/*`, `/api/v1/health/redis`, `/api/docs*` | `auth-service`         |
| `/api/v1/departments/*`, `/api/v1/employees/*`                                                                                                                                      | `employee-service`     |
| `/api/v1/tasks/*`                                                                                                                                                                   | `task-service`         |
| `/api/v1/notifications/*`                                                                                                                                                           | `notification-service` |
| `/socket.io` (HTTP polling + WebSocket upgrade)                                                                                                                                     | `auth-service`         |
| `/`, `/health`, `/metrics`                                                                                                                                                          | `api-gateway` (own)    |

### Versioning

- `/api/v1/...` — stable v1 controllers.
- `/api/v2/...` — v2 products; same data, different response shape.
- `/` and `/health` are version-neutral.

### System

| Method | Path                          | Auth | Description                                                             |
| ------ | ----------------------------- | ---- | ----------------------------------------------------------------------- |
| GET    | `/`                           | —    | Gateway metadata, configured service URLs and API versions              |
| GET    | `/health`                     | —    | Terminus aggregate health (`200` if all services up, `503` if degraded) |
| GET    | `/metrics`                    | —    | Prometheus metrics (version-neutral)                                    |
| GET    | `/api/docs`, `/api/docs-json` | —    | Swagger UI / OpenAPI JSON proxied to `auth-service`                     |

Per-service `/health` endpoints check their own dependencies (auth: DB/Redis;
employee: DB/Redis/Kafka; task: DB/Redis/Kafka; notification: Redis/Kafka).

### Authentication

| Method | Path                    | Auth | Description                       |
| ------ | ----------------------- | ---- | --------------------------------- |
| POST   | `/api/v1/auth/register` | —    | Register a user and receive a JWT |
| POST   | `/api/v1/auth/login`    | —    | Sign in and receive a JWT         |
| GET    | `/api/v1/auth/me`       | JWT  | Current user from the token       |

Send the token as `Authorization: Bearer <accessToken>`.

### Users

| Method | Path                | Roles | Description                            |
| ------ | ------------------- | ----- | -------------------------------------- |
| GET    | `/api/v1/users`     | Admin | Paginated/filterable user list         |
| GET    | `/api/v1/users/me`  | Any   | Current profile                        |
| PATCH  | `/api/v1/users/me`  | Any   | Update current profile                 |
| GET    | `/api/v1/users/:id` | Admin | User by id                             |
| POST   | `/api/v1/users`     | Admin | Create a user with a role              |
| PATCH  | `/api/v1/users/:id` | Admin | Update name/email/role/status/password |
| DELETE | `/api/v1/users/:id` | Admin | Soft delete (deactivate) a user        |

Admins cannot deactivate their own account, and the system must keep at least one active
admin. Deactivated users cannot sign in and existing tokens stop working immediately.

### Products

| Method | Path                   | Roles          | Description              |
| ------ | ---------------------- | -------------- | ------------------------ |
| GET    | `/api/v1/products`     | —              | List (v1 shape)          |
| GET    | `/api/v1/products/:id` | —              | Product by id (v1 shape) |
| POST   | `/api/v1/products`     | Admin, Manager | Create                   |
| PATCH  | `/api/v1/products/:id` | Admin, Manager | Update                   |
| DELETE | `/api/v1/products/:id` | Admin, Manager | Soft delete (deactivate) |
| GET    | `/api/v2/products`     | —              | List (v2 shape)          |
| GET    | `/api/v2/products/:id` | —              | Product by id (v2 shape) |
| POST   | `/api/v2/products`     | Admin, Manager | Create (v2 shape)        |
| PATCH  | `/api/v2/products/:id` | Admin, Manager | Update (v2 shape)        |
| DELETE | `/api/v2/products/:id` | Admin, Manager | Deactivate (v2 shape)    |

v1 returns `{ data, meta }`; v2 returns `{ items, pagination }` and adds computed
`inStock`, `priceFormatted` and `categoryLabel` fields. Existing v1 clients keep working.

### Orders

| Method | Path                        | Roles          | Description                                     |
| ------ | --------------------------- | -------------- | ----------------------------------------------- |
| GET    | `/api/v1/orders`            | Any            | Users see their own orders; admins/managers all |
| GET    | `/api/v1/orders/:id`        | Any            | Order details (ownership enforced)              |
| POST   | `/api/v1/orders`            | Any            | Create an order, atomically decrements stock    |
| PATCH  | `/api/v1/orders/:id/status` | Admin, Manager | Guarded status transitions                      |
| DELETE | `/api/v1/orders/:id`        | Any            | Cancel and restore stock (ownership enforced)   |

Statuses: `pending → paid → shipped → delivered`; `pending`/`paid` can move to `cancelled`.
Order creation, cancellation/stock restoration and status changes run in database
transactions with conditional stock updates and pessimistic row locks.

### Audit logs

| Method | Path                 | Roles | Description                                |
| ------ | -------------------- | ----- | ------------------------------------------ |
| GET    | `/api/v1/audit-logs` | Admin | Paginated audit events with filters/search |

Important events are persisted: registrations, logins (including failures), user changes,
product changes, order creation/status/cancellation and seeding. Audit writes never break
the business operation.

### Chat

| Method | Path                    | Roles | Description                                               |
| ------ | ----------------------- | ----- | --------------------------------------------------------- |
| GET    | `/api/v1/chat/messages` | Any   | Paginated persisted messages, newest first, with authors  |
| POST   | `/api/v1/chat/messages` | Any   | Create a message (trimmed, 1–2000 chars) and broadcast it |

REST responses use `{ data, meta }` for the list and `{ data }` for creation.

Real-time transport uses Socket.IO on namespace `/chat` (path `/socket.io`) with the JWT
access token passed in the handshake `auth.token` (or an `Authorization: Bearer` header).
Connections are rejected for missing/invalid/expired tokens and inactive users; an open
socket is disconnected when its access token expires, and sends re-check that the user is
still active.

Events:

- Client → server: `message:send` `{ content }` with ack
  `{ ok: true, data: ChatMessage }` or `{ ok: false, error: string }`; `typing`
  `{ isTyping: boolean }`.
- Server → clients: `message:new` `{ data: ChatMessage }`, `presence:online`
  `{ data: ChatUser[] }`, `typing:update` `{ data: { user: ChatUser, isTyping: boolean } }`,
  where `ChatUser = { id, name, email, role }`.

Messages are stored in `chat_messages`. Online presence/typing state is kept in memory per
instance (the default Socket.IO adapter, no Redis adapter).

## Collection query parameters

All list endpoints support:

- `page` (default `1`), `limit` (default `10`, max `100`)
- `order` = `asc` | `desc`
- `sortBy` — resource-specific allowlist
- `search` — case-insensitive search where the resource supports it

Resource filters:

- Products: `category`, `minPrice`, `maxPrice`, `inStock`
- Users: `role`, `isActive`
- Orders: `status`, `userId` (admins/managers), `dateFrom`, `dateTo`
- Audit logs: `action`, `entityType`, `actorId`, `dateFrom`, `dateTo`

Example:

```http
GET /api/v1/products?page=2&limit=5&category=books&minPrice=20&maxPrice=100&sortBy=price&order=asc
```

Response metadata:

```json
{
  "data": [],
  "meta": {
    "page": 2,
    "limit": 5,
    "total": 42,
    "totalPages": 9,
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

## Unified error format

Every error uses the same body and carries the request id:

```json
{
  "statusCode": 400,
  "error": "Validation Failed",
  "message": ["email: email must be an email"],
  "path": "/api/v1/auth/register",
  "method": "POST",
  "timestamp": "2026-01-01T10:00:00.000Z",
  "requestId": "a4f3c2d1-...",
  "traceId": "a4f3c2d1-..."
}
```

`X-Request-Id` and `X-Trace-Id` are accepted from the client or generated by the gateway;
they are echoed in the response and propagated through service calls, gRPC metadata,
outbox rows, Kafka headers and BullMQ jobs. Database constraint errors are translated to
`409 Conflict`; unexpected errors return a generic `500` message while the stack is logged
server-side. Gateway preserves downstream error statuses/bodies (`401`, `409`, ...) and
returns `502` only when the downstream connection fails.

## Security

- Input validation with `whitelist` + `forbidNonWhitelisted` (unknown fields are rejected).
- Passwords hashed with bcrypt (cost 10), never returned by the API.
- JWT bearer authentication; users are reloaded per request so deactivation/role changes
  apply immediately. Socket.IO handshakes verify the JWT and reload the user as well;
  expired-token sockets are disconnected and message sends re-check active status.
- Gateway validates JWTs and forwards identity only via trusted internal headers
  (`x-user-id`, `x-user-role`, `x-user-email`, `x-user-name`, `x-internal-token`);
  client-supplied identity/internal/hop-by-hop headers are stripped before proxying.
- Domain services and the employee gRPC server require `x-internal-token` matching
  `INTERNAL_API_KEY` for trusted internal calls; external calls still require Bearer JWT.
- Role and ownership checks on restricted resources.
- Helmet security headers and `x-powered-by` disabled.
- Configurable CORS allowlist; Socket.IO CORS uses the same allowlist.
- Rate limiting (global plus a stricter login/register limit backed by Redis).
- Environment validation at boot; production refuses the example JWT secret.

## Documentation

- Swagger UI: `http://localhost:3010/api/docs` (proxied by the gateway to `auth-service`)
- OpenAPI JSON: `http://localhost:3010/api/docs-json`
- Direct service docs: auth `:3003/api/docs`, employee `:3002/api/docs`,
  task `:3004/api/docs`, notification `:3005/api/docs`.

Both v1 and v2 routes appear in the document, with bearer authentication configured.

## Tests

```bash
npm test          # unit tests (focused specs for gateway, outbox, gRPC, notifications, helpers)
npm run test:e2e  # e2e suite against PostgreSQL (auth, gateway proxy, employees/tasks modules)
npm run test:cov  # coverage
npm run build:all # build all five services to dist/apps/<service>/main.js
```

E2E tests use dedicated databases `auth_test`, `employee_test` and `task_test` (created
automatically by global setup, schema built once), truncate tables before each spec file and
run sequentially. They must never be pointed at development databases. Auth e2e specs boot
`AuthAppModule` with its database/schema and clear Redis login-throttle keys; gateway e2e
specs proxy to an in-process fake upstream to verify pass-through, header stripping, JWT
identity injection, 502 behavior, health aggregation and 404 handling.

Covered flows include registration/login, invalid tokens, role enforcement, user admin
safeguards, product CRUD in v1/v2, filtering/search/sorting/pagination, order ownership,
transactional stock rollback, cancellation, status transitions, audit events, CORS, error
format, generated Swagger docs, chat REST validation/pagination and Socket.IO auth,
broadcasts, presence, typing, REST-to-socket broadcast and token-expiry disconnects;
plus gateway proxy behavior, outbox locking/retry queries, employee gRPC metadata/deadline/
error mapping and notification idempotency/retry/DLQ handling.

## Observability

### Prometheus, Grafana, Kafka UI, Elasticsearch and Kibana

Docker Compose starts Kafka UI (`http://localhost:8080`), Prometheus
(`http://localhost:9090`), Grafana (`http://localhost:3001`, `admin` / `admin`),
Elasticsearch (`http://localhost:9200`) and Kibana (`http://localhost:5601`).
Detailed instructions and troubleshooting live in
[`docs/monitoring-and-logging.md`](./docs/monitoring-and-logging.md).

- `GET /metrics` is version-neutral, public and unthrottled on every service
  (`http://localhost:3010/metrics` on the gateway). It exposes `prom-client` default
  Node.js metrics (CPU, memory, event loop, GC, handles) plus:
  - `http_requests_total{method,route,status_code}`
  - `http_request_duration_seconds` histogram (`method,route,status_code`)
  - `http_request_errors_total{method,route,status_code,error_type}` (`4xx`/`5xx`)
  - `http_requests_in_flight`
  - `app_uptime_seconds`
- Kafka UI (`http://localhost:8080`, container `kafka_ui`) connects to the internal
  broker listener `kafka:29092`. Use it to inspect event topics
  (`employee.*.v1`, `task.*.v1`, `*.retry.1..3`, `*.dlq`), message keys/headers/JSON
  envelopes, consumer groups and to send test messages. When running services on the
  host, keep `KAFKA_ENABLED=true` and `KAFKA_BROKERS=localhost:9092` in `backend/.env`;
  otherwise outbox rows stay unpublished while Kafka is healthy.
- Prometheus scrapes `api-gateway:3010/metrics` every 5s
  (`monitoring/prometheus/prometheus.yml`).
- Grafana provisioning defines the `Prometheus` data source (`http://prometheus:9090`) and
  loads the `NestJS Overview` dashboard (requests/sec, duration, 4xx/5xx, CPU, memory,
  event loop lag, requests in flight, uptime).
- Every service uses `StructuredLogger`: one JSON object per line (`timestamp`, `level`, `service`,
  `context`, `event`, extra fields, `stack`/`error`). Logs go to stdout/stderr and are
  batched via Elasticsearch `_bulk` into the `nestjs-logs` index; failures are logged once
  and never break requests. Kibana can query `event: employee.created` or `level: error`
  after creating a `nestjs-logs` data view with time field `timestamp`/`@timestamp`.
  Filebeat/Logstash are intentionally not required at this stage.

### NestJS Observe

Services are instrumented with [NestJS Observe](https://observe.nestjs.com). They send no
telemetry until credentials exist. Run `npx @nestjs/observe link` in `backend/` to write
`OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` into `.env`, or set them in the environment for
deployment. Database spans are disabled in tests to keep output quiet.
