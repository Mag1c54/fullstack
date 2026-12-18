# Fullstack API (NestJS + PostgreSQL)

REST API for a small e-commerce domain (users, products, orders, audit logs) plus a
real-time chat over Socket.IO, with JWT authentication, role-based access control, API
versioning, pagination/filtering/sorting/search, transactional writes, structured logging,
a unified error format and OpenAPI documentation.

## Stack

- NestJS 12 (ESM), TypeScript
- PostgreSQL 16 + TypeORM 1.x
- `@nestjs/jwt`, `bcryptjs`, `class-validator`, `class-transformer`
- `@nestjs/swagger` (OpenAPI 3), `helmet`, `@nestjs/throttler`
- `@nestjs/websockets` + Socket.IO (`/chat` namespace, JWT handshake auth)
- `prom-client` + Prometheus/Grafana and structured JSON logs shipped to Elasticsearch/Kibana
- Vitest + Supertest + `socket.io-client` for unit and e2e tests

## Getting started

```bash
cd backend
npm install

# Start PostgreSQL (and the optional dev container)
docker compose up -d postgres

# Load the environment
cp .env.example .env   # DB_HOST is localhost for running outside Docker

# Create the schema and seed test data
npm run db:seed

# Start the API in watch mode
npm run start:dev
```

The API listens on `http://localhost:3000` by default. When you run the whole stack with
`docker compose up`, the app container has `DB_HOST=postgres` and the same `PORT` mapping.

> `docker compose up` exposes PostgreSQL on `5432`, pgAdmin on `5050`, Prometheus on `9090`,
> Grafana on `3001`, Elasticsearch on `9200` and Kibana on `5601`. See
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

| Variable                          | Default                                           | Purpose                                              |
| --------------------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| `PORT`                            | `3000`                                            | HTTP port                                            |
| `DB_HOST`                         | `localhost`                                       | PostgreSQL host (`postgres` inside Compose)          |
| `DB_PORT`                         | `5432`                                            | PostgreSQL port                                      |
| `DB_USERNAME`                     | `postgres`                                        | Database user                                        |
| `DB_PASSWORD`                     | `postgres`                                        | Database password                                    |
| `DB_DATABASE`                     | `nestdb`                                          | Database name                                        |
| `DB_SYNCHRONIZE`                  | `true` in dev                                     | Let TypeORM create/update the schema                 |
| `DB_LOGGING`                      | `false`                                           | Log SQL queries                                      |
| `JWT_SECRET`                      | — (required)                                      | JWT signing secret, at least 16 characters           |
| `JWT_EXPIRES_IN_SECONDS`          | `3600`                                            | Access token lifetime                                |
| `CORS_ORIGIN`                     | `*`                                               | Comma-separated allowed origins                      |
| `API_DOCS_PATH`                   | `api/docs`                                        | Swagger UI path                                      |
| `LOG_REQUESTS`                    | `true`                                            | Structured access logs                               |
| `ELASTICSEARCH_URL`               | `http://localhost:9200` (example; empty disables) | Elasticsearch base URL for log shipping              |
| `ELASTICSEARCH_INDEX`             | `nestjs-logs`                                     | Elasticsearch index for structured logs              |
| `ELASTICSEARCH_ENABLED`           | `true` when `ELASTICSEARCH_URL` is set            | Explicitly enable/disable Elasticsearch log shipping |
| `ELASTICSEARCH_FLUSH_INTERVAL_MS` | `1000`                                            | Log batch flush interval                             |
| `ELASTICSEARCH_BATCH_SIZE`        | `100`                                             | Max log records per Elasticsearch bulk request       |
| `THROTTLE_TTL_MS`                 | `60000`                                           | Rate-limit window                                    |
| `THROTTLE_LIMIT`                  | `100`                                             | Requests per window per IP                           |
| `APP_NAME`                        | `Fullstack API`                                   | Service name shown in `/`                            |

`DB_SYNCHRONIZE=true` is convenient for development and tests. Use migrations and
`DB_SYNCHRONIZE=false` in production.

## Project structure

```text
src/
  app.module.ts            root module (config, database, throttling, features, queues, Observe)
  bootstrap.ts             versioning, prefix, Swagger, CORS, Helmet, validation, filters
  main.ts                  entry point
  config/                  configuration, env validation, Swagger document builder
  common/
    decorators/            @Public, @Roles, @CurrentUser
    dto/                   shared pagination/sorting DTOs
    filters/               unified exception filter
    guards/                JwtAuthGuard, RolesGuard
    adapters/              Socket.IO adapter with the shared CORS allowlist
    interfaces/            authenticated request/user types
    middleware/            request id + access logging
    security/              bcrypt password service (+ unit spec)
    utils/                 pagination, transformers (+ unit specs)
  auth/                    register/login/refresh/logout/me, forgot/reset password, JWT strategy
  users/                   user CRUD, roles, profile, admin safeguards
  products/                product CRUD (v1 + v2 controllers), filtering, search, v2 mapper
  orders/                  orders, order items, status transitions, stock transactions
  departments/             departments CRUD with Redis cache invalidation
  employees/               employees CRUD, S3 image upload/delete
  tasks/                   tasks CRUD, assignment, cache, queue events
  chat/                    persisted chat messages, REST history and Socket.IO gateway
  audit/                   persisted audit log and admin read endpoint
  notifications/           BullMQ queues/processors and task event handlers
  redis/                   Redis module, service and constants (cache, rate limits, locks)
  storage/                 S3-compatible storage module/service
  health/                  dependency health checks (database, Redis, S3)
  metrics/                 Prometheus /metrics endpoint, registry and HTTP metrics middleware
  logging/                 structured JSON logger and Elasticsearch bulk log sink
  database/seeds/          idempotent seed service and CLI runner
monitoring/                Prometheus scrape config and Grafana provisioning/dashboard
test/                      e2e specs, test database bootstrap and helpers
docs/                      redis-and-s3 and monitoring-and-logging integration notes
.agents/, .claude/         reference NestJS agent skills (not runtime code)
```

Folder rules:

- **`src/<domain>/`** — one NestJS module per domain (`*.module.ts`, controllers, services,
  entities, enums, DTOs in `dto/`). Controllers stay thin (validation, role checks, audit
  calls); business logic, transactions and cache invalidation live in services. Keep
  relative ESM imports ending in `.js`, use `import.meta.dirname`, never `jest`.
- **`src/common/`** — shared infrastructure only, no domain logic; unit tests sit beside
  code as `*.spec.ts`.
- **`src/config/`** — typed configuration, env validation and Swagger setup; secrets come
  from env only.
- **`src/database/seeds/`** — idempotent seed data and standalone CLI runner.
- **`test/`** — e2e specs (`*.e2e-spec.ts`) and helpers only; dedicated database ending in
  `_test`, schema built once and tables truncated before each spec file.
- **API response contracts** — `users`/`products v1`/`orders`/`audit-logs`/`chat/messages`
  use `{ data, meta }` for lists and `{ data }` for items; `products v2` uses
  `{ items, pagination }` / `{ item }`; `departments`/`employees`/`tasks` return
  `{ items, meta }` for lists and raw entities for items; employee image upload is
  multipart with field `image`. Any change here must be synced with
  `frontend/src/shared/types/api.ts`, `frontend/src/shared/api/endpoints.ts`, the affected
  pages, and both `SKILL.md` files.
- **Tests** — new behavior gets focused tests: unit spec beside the code or e2e when API /
  DB / transaction behavior changes. Root git hooks live in `.husky/`: `pre-commit` runs
  lint-staged (Prettier + `oxlint` for touched projects), `pre-push` runs `npm test`.

## API

Base URL: `http://localhost:3000`.

### Versioning

- `/api/v1/...` — stable v1 controllers.
- `/api/v2/...` — v2 products; same data, different response shape.
- `/` and `/health` are version-neutral.

### System

| Method | Path       | Auth | Description                          |
| ------ | ---------- | ---- | ------------------------------------ |
| GET    | `/`        | —    | Service metadata and API versions    |
| GET    | `/health`  | —    | Liveness + database check            |
| GET    | `/metrics` | —    | Prometheus metrics (version-neutral) |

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
  "requestId": "a4f3c2d1-..."
}
```

`X-Request-Id` is accepted from the client or generated; it is echoed in the response and
included in access logs, error logs and audit entries. Database constraint errors are
translated to `409 Conflict`; unexpected errors return a generic `500` message while the
stack is logged server-side.

## Security

- Input validation with `whitelist` + `forbidNonWhitelisted` (unknown fields are rejected).
- Passwords hashed with bcrypt (cost 10), never returned by the API.
- JWT bearer authentication; users are reloaded per request so deactivation/role changes
  apply immediately. Socket.IO handshakes verify the JWT and reload the user as well;
  expired-token sockets are disconnected and message sends re-check active status.
- Role and ownership checks on restricted resources.
- Helmet security headers and `x-powered-by` disabled.
- Configurable CORS allowlist.
- Rate limiting (global plus a stricter login/register limit).
- Environment validation at boot; production refuses the example JWT secret.

## Documentation

- Swagger UI: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs-json`

Both v1 and v2 routes appear in the document, with bearer authentication configured.

## Tests

```bash
npm test          # unit tests (helpers, password hashing, system controller)
npm run test:e2e  # e2e suite against PostgreSQL
npm run test:cov  # coverage
```

E2E tests use a dedicated `nestdb_test` database (created automatically by global setup,
schema built once), truncate its tables before each spec file and run sequentially. They
must not be pointed at the development database. Defaults can be overridden with `DB_HOST`, `DB_PORT`,
`DB_USERNAME`, `DB_PASSWORD` and `DB_DATABASE`; keep `DB_DATABASE` ending in `_test`.

Covered flows include registration/login, invalid tokens, role enforcement, user admin
safeguards, product CRUD in v1/v2, filtering/search/sorting/pagination, order ownership,
transactional stock rollback, cancellation, status transitions, audit events, CORS, error
format, generated Swagger docs, chat REST validation/pagination and Socket.IO auth,
broadcasts, presence, typing, REST-to-socket broadcast and token-expiry disconnects.

## Observability

### Prometheus, Grafana, Elasticsearch and Kibana

Docker Compose starts Prometheus (`http://localhost:9090`), Grafana (`http://localhost:3001`,
`admin` / `admin`), Elasticsearch (`http://localhost:9200`) and Kibana
(`http://localhost:5601`). Detailed instructions and troubleshooting live in
[`docs/monitoring-and-logging.md`](./docs/monitoring-and-logging.md).

- `GET /metrics` is version-neutral, public and unthrottled. It exposes `prom-client`
  default Node.js metrics (CPU, memory, event loop, GC, handles) plus:
  - `http_requests_total{method,route,status_code}`
  - `http_request_duration_seconds` histogram (`method,route,status_code`)
  - `http_request_errors_total{method,route,status_code,error_type}` (`4xx`/`5xx`)
  - `http_requests_in_flight`
  - `app_uptime_seconds`
- Prometheus scrapes `nestjs:3000/metrics` every 5s (`monitoring/prometheus/prometheus.yml`).
- Grafana provisioning defines the `Prometheus` data source (`http://prometheus:9090`) and
  loads the `NestJS Overview` dashboard (requests/sec, duration, 4xx/5xx, CPU, memory,
  event loop lag, requests in flight, uptime).
- NestJS uses `StructuredLogger`: one JSON object per line (`timestamp`, `level`, `service`,
  `context`, `event`, extra fields, `stack`/`error`). Logs go to stdout/stderr and are
  batched via Elasticsearch `_bulk` into the `nestjs-logs` index; failures are logged once
  and never break requests. Kibana can query `event: employee.created` or `level: error`
  after creating a `nestjs-logs` data view with time field `timestamp`/`@timestamp`.
  Filebeat/Logstash are intentionally not required at this stage.

### NestJS Observe

The app is instrumented with [NestJS Observe](https://observe.nestjs.com). It sends no
telemetry until credentials exist. Run `npx @nestjs/observe link` in `backend/` to write
`OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` into `.env`, or set them in the environment for
deployment. Database spans are disabled in tests to keep output quiet.
