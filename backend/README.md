# Fullstack API (NestJS Microservices Monorepo)

NestJS 12 monorepo behind a single API Gateway. It exposes the e-commerce API
(users, products, orders, payments, audit logs, real-time chat), CRM domains
(departments, employees, tasks), and the communication/reporting feature set:
in-app notifications (REST + SSE), email and SMS campaigns, OTP/MFA, OAuth 2.0
(Google/Yandex), PDF/XLSX/CSV reports, and incoming/outgoing webhooks. Clients use a
consistent contract: JWT authentication, role-based access control, API versioning,
pagination/filtering/sorting/search, transactional writes, structured logging, a
unified error format and OpenAPI documentation.

## Services and ports

| Service                | HTTP port(s)         | Database / dependencies                               | Responsibilities                                                                                                                            |
| ---------------------- | -------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-gateway`          | `3010`               | —                                                     | Public entry point: reverse proxy (including SSE streams), JWT identity forwarding, Socket.IO proxy, `/health`, `/metrics`, Swagger proxy   |
| `auth-service`         | `3003`               | `auth_db`, Redis, S3, notification-service            | Auth/JWT/refresh, OTP + TOTP MFA, OAuth 2.0, users, audit, products v1/v2, orders, payments, chat (REST + Socket.IO), seeds, Swagger        |
| `employee-service`     | `3002`, gRPC `50051` | `employee_db`, Redis, S3, Kafka                       | Departments, employees, image upload, outbox events, gRPC `EmployeeService`, internal report rows                                           |
| `task-service`         | `3004`               | `task_db`, Redis, Kafka                               | Tasks, assignee validation/enrichment via gRPC, transactional outbox events, internal report rows                                           |
| `notification-service` | `3005`               | `notification_db`, Redis, Kafka, BullMQ, SMTP/Mailpit | Kafka consumers, notification REST/SSE, email templates/campaigns/suppressions, SMS templates/campaigns/opt-outs, webhooks, retries/DLQ     |
| `report-service`       | `3006`               | `report_db`, Redis, BullMQ, S3/MinIO or local storage | Report jobs and cron schedules, PDF/XLSX/CSV generation, presigned/local downloads, internal data fetching from auth/employee/task services |

Infrastructure in Compose: PostgreSQL `5432` (creates `auth_db`, `employee_db`,
`task_db`, `notification_db`, `report_db` via
`docker/postgres/init/01-create-databases.sql`), Redis `6379` (`noeviction`; ports publish
on `127.0.0.1`), Zookeeper `2181`, Kafka `9092` and one-shot `kafka-init` that creates all
versioned topics before services start, Kafka UI `8080` (`kafbat/kafka-ui`, cluster `local`
→ `kafka:29092`), Mailpit SMTP `1025` / UI `8025`, and MinIO S3 `9000` / console `9001`
(with `minio-init` creating the report bucket/volume).

## How services communicate

- **Gateway → services**: `@nestjs/axios` reverse proxy forwards method, path, query,
  body and response status/headers unchanged (`401`, `409`, etc. pass through
  untouched; `502` is returned only on a network failure). Before proxying it rejects
  non-canonical/traversal paths (`..`, URL-encoded `%2e`/`%2f`/`%5c`, `//`, `\`, NUL) with
  `400`; SSE paths match with or without trailing slash. The gateway always runs with
  `trust proxy = 0`, strips spoofed `x-user-*`, `x-internal-token`, `x-forwarded-for`,
  `x-real-ip` and `forwarded`, verifies the JWT bearer token, injects only verified
  `X-User-Id`, `X-User-Role`, `X-User-Email`, `X-User-Name` (never `x-internal-token`) and
  sets `X-Forwarded-For` from the socket address. Other services honour `TRUST_PROXY` hops
  (default `0`). Socket.IO (`/socket.io`) and `/api/docs*` are also proxied.
- **Internal auth**: domain services validate `x-internal-token` against
  `INTERNAL_API_KEY` (constant-time) for internal HTTP endpoints; gateway forwards
  `x-user-*` identity headers only. Internal gRPC/HTTP calls between services send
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
- **Notifications and SSE**: `notification-service` consumes all base/retry/DLQ
  topics, deduplicates with atomic Redis `SET NX` (`notification:event:<eventId>`, 24h TTL)
  and enqueues BullMQ jobs with deterministic id
  `notification-event-<eventType>-<eventId>-a<attempt>` (BullMQ disallows `:` in custom
  ids). Retries are scheduled as delayed BullMQ jobs. In-app notifications are stored in
  `notification_db` (notification + delivery in one transaction) and streamed to clients
  over SSE, with cross-instance delivery via Redis pub/sub (`notifications:stream`).
  Failed jobs are routed to `*.retry.1..3` with configured delays and, after exhaustion,
  to `*.dlq`; DLQ records are stored in Redis (`notification:dlq:<eventId>`), malformed or
  out-of-range messages in `notification:dlq:malformed:<sha256>`, with the failure reason
  preserved and logged.
- **Internal HTTP**: trusted service calls use `x-internal-token` and
  `x-trace-id`. `report-service` fetches report rows from
  `GET /api/internal/reports/{orders,products,payments,audit,users}` (`auth-service`),
  `/api/internal/reports/employees` (`employee-service`) and
  `/api/internal/reports/tasks` (`task-service`) with cursor pagination and date
  filters. `notification-service` exposes `POST /api/internal/notifications` for
  transactional notifications (OTP/SMS/email/payment events) and
  `POST /api/internal/webhooks/events` for internal event dispatch.
- **Payments**: `payments` lives in `auth-service` next to orders; creation serializes per
  order, provider webhooks update the payment and order (`PAID`) atomically and enqueue
  internal notifications only on a real status transition. Mock webhooks are HMAC-signed;
  YooKassa webhooks are verified server-side via `getPayment` and local amount/currency
  checks. Cancelling an order cancels pending payments and refunds captured payments.
  Refunds lock the payment row, count committed refunds and never exceed the amount.
- **Tracing**: `X-Trace-Id`/`X-Request-Id` are accepted or generated at the gateway
  and propagated through HTTP, gRPC metadata, outbox rows, Kafka headers and BullMQ
  job payloads.

## Stack

- NestJS 12 monorepo (ESM), TypeScript, `nest-cli.json` projects per service
- PostgreSQL 16 + TypeORM 1.x (database per stateful service: `auth_db`,
  `employee_db`, `task_db`, `notification_db`, `report_db`)
- `@nestjs/jwt`, `bcryptjs`, `class-validator`, `class-transformer`
- `@nestjs/swagger` (OpenAPI 3), `helmet`, `@nestjs/throttler`, `@nestjs/terminus`
- gRPC (`@grpc/grpc-js` + `@grpc/proto-loader`), Kafka (`kafkajs`), BullMQ + Redis, S3
- `@nestjs/websockets` + Socket.IO (`/chat` namespace, JWT handshake auth); SSE for
  notifications (`@Sse`, no Socket.IO for notifications)
- `@nestjs/mail`/Nodemailer + SMTP (Mailpit locally, log transport fallback),
  Handlebars + MJML, `@nestjs/schedule`
- `openid-client` (Google OIDC) + Yandex OAuth2 adapter, `otplib` TOTP, `qrcode`,
  `libphonenumber-js`, SMS.ru REST adapter with dev mock
- `pdfmake`, `exceljs`, `cron-parser`, S3 presigned URLs with local filesystem fallback
- HMAC signatures (email/SMS/payment/webhook), AES-256-GCM secret encryption,
  SSRF validator for outgoing webhooks
- `prom-client` + Prometheus/Grafana and structured JSON logs shipped to Elasticsearch/Kibana
- Vitest + Supertest + `socket.io-client` for unit and e2e tests

## Getting started

```bash
cd backend
npm install

# Start infrastructure (PostgreSQL, Redis, Kafka + topics, Mailpit, MinIO)
docker compose up -d postgres redis kafka kafka-init mailpit minio

# Load the environment
cp .env.example .env   # DB_HOST is localhost for running outside Docker

# Build all six services (dist/apps/<service>/main.js)
npm run build:all

# Create the schema and seed auth data
npm run db:seed

# Run each service in its own terminal
npm run start:auth
npm run start:employee
npm run start:task
npm run start:notification
npm run start:report
npm run start:gateway   # http://localhost:3010/api/docs
```

The public API listens on `http://localhost:3010` (API Gateway). When you run the
whole stack with `docker compose up --build`, each container runs its own service
from the same multi-stage `Dockerfile` and only the gateway publishes port `3010`.

> `docker compose up` exposes PostgreSQL on `5432`, Redis on `6379`, Kafka on `9092`,
> Kafka UI on `8080`, Mailpit SMTP `1025` / UI `8025`, MinIO `9000` / console `9001`,
> pgAdmin on `5050`, Prometheus on `9090`, Grafana on `3001`, Elasticsearch on `9200`
> and Kibana on `5601`. See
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

| Variable                                 | Default                                             | Purpose                                                             |
| ---------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- |
| `PORT`                                   | `3010`                                              | Gateway HTTP port                                                   |
| `API_GATEWAY_PORT`                       | `3010`                                              | API Gateway port                                                    |
| `AUTH_SERVICE_PORT`                      | `3003`                                              | Auth service HTTP port                                              |
| `EMPLOYEE_SERVICE_PORT`                  | `3002`                                              | Employee service HTTP port                                          |
| `TASK_SERVICE_PORT`                      | `3004`                                              | Task service HTTP port                                              |
| `NOTIFICATION_SERVICE_PORT`              | `3005`                                              | Notification service HTTP port                                      |
| `REPORT_SERVICE_PORT`                    | `3006`                                              | Report service HTTP port                                            |
| `EMPLOYEE_GRPC_PORT`                     | `50051`                                             | Employee gRPC server port                                           |
| `AUTH_SERVICE_URL`                       | `http://localhost:3003`                             | Gateway → auth service                                              |
| `EMPLOYEE_SERVICE_URL`                   | `http://localhost:3002`                             | Gateway → employee service                                          |
| `TASK_SERVICE_URL`                       | `http://localhost:3004`                             | Gateway → task service                                              |
| `NOTIFICATION_SERVICE_URL`               | `http://localhost:3005`                             | Gateway → notification service                                      |
| `REPORT_SERVICE_URL`                     | `http://localhost:3006`                             | Gateway/report-service → report service                             |
| `EMPLOYEE_GRPC_URL`                      | `localhost:50051`                                   | Task service → employee gRPC                                        |
| `EMPLOYEE_GRPC_DEADLINE_MS`              | `2000`                                              | gRPC deadline for employee calls                                    |
| `PROXY_REQUEST_TIMEOUT_MS`               | `5000`                                              | Gateway upstream timeout                                            |
| `TRUST_PROXY`                            | `0`                                                 | Trusted reverse-proxy hops for domain services (gateway always `0`) |
| `PUBLIC_API_URL`                         | `http://localhost:3010`                             | Public API base URL used in email unsubscribe links                 |
| `INTERNAL_API_KEY`                       | change-me string                                    | Shared service-to-service and gRPC internal token                   |
| `DB_HOST`                                | `localhost`                                         | PostgreSQL host (`postgres` inside Compose)                         |
| `DB_PORT`                                | `5432`                                              | PostgreSQL port                                                     |
| `DB_USERNAME`                            | `postgres`                                          | Database user                                                       |
| `DB_PASSWORD`                            | `change_me` (example)                               | Database password                                                   |
| `DB_DATABASE`                            | `auth_db`                                           | Fallback database name                                              |
| `AUTH_DB_DATABASE`                       | `auth_db`                                           | Auth service database                                               |
| `EMPLOYEE_DB_DATABASE`                   | `employee_db`                                       | Employee service database                                           |
| `TASK_DB_DATABASE`                       | `task_db`                                           | Task service database                                               |
| `NOTIFICATION_DB_DATABASE`               | `notification_db`                                   | Notification service database                                       |
| `REPORT_DB_DATABASE`                     | `report_db`                                         | Report service database                                             |
| `DB_SYNCHRONIZE`                         | `false` (example; `true` only if opted in for dev)  | Let TypeORM create/update the schema (forbidden in production)      |
| `DB_LOGGING`                             | `false`                                             | Log SQL queries                                                     |
| `DB_POOL_MAX`                            | `20`                                                | Connection pool size per service                                    |
| `DB_IDLE_TIMEOUT_MS`                     | `30000`                                             | Idle connection timeout                                             |
| `JWT_SECRET`                             | — (required)                                        | JWT signing secret, at least 16 characters                          |
| `JWT_EXPIRES_IN_SECONDS`                 | `3600`                                              | Access token lifetime                                               |
| `JWT_REFRESH_EXPIRES_IN_SECONDS`         | `604800`                                            | Refresh token lifetime                                              |
| `CORS_ORIGIN`                            | `*`                                                 | Comma-separated allowed origins                                     |
| `API_DOCS_PATH`                          | `api/docs`                                          | Swagger UI path                                                     |
| `LOG_REQUESTS`                           | `true`                                              | Structured access logs                                              |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_DB` | `localhost` / `6379` / `0`                          | Redis connection (cache, rate limits, idempotency)                  |
| `KAFKA_ENABLED`                          | `true` (example / Compose)                          | Enable Kafka producer/consumers                                     |
| `KAFKA_BROKERS`                          | `localhost:9092`                                    | Comma-separated Kafka brokers                                       |
| `KAFKA_CLIENT_ID` / `KAFKA_GROUP_ID`     | `fullstack-service` / `notification-service`        | Kafka client/group identifiers                                      |
| `OUTBOX_ENABLED`                         | `true`                                              | Run outbox pollers in employee/task services                        |
| `OUTBOX_POLL_INTERVAL_MS`                | `500`                                               | Outbox poll interval                                                |
| `OUTBOX_BATCH_SIZE`                      | `20`                                                | Max outbox rows per poll                                            |
| `OUTBOX_LEASE_MS`                        | `30000`                                             | Outbox processing lease                                             |
| `NOTIFICATION_RETRY_DELAYS_MS`           | `1000,5000,15000`                                   | Delays for retry.1, retry.2, retry.3                                |
| `NOTIFICATION_IDEMPOTENCY_TTL_SECONDS`   | `86400`                                             | Redis idempotency TTL                                               |
| `ELASTICSEARCH_URL`                      | `http://localhost:9200` (example; empty disables)   | Elasticsearch base URL for log shipping                             |
| `ELASTICSEARCH_INDEX`                    | `nestjs-logs`                                       | Elasticsearch index for structured logs                             |
| `ELASTICSEARCH_ENABLED`                  | `true` (example / Compose; default when URL is set) | Explicitly enable/disable Elasticsearch log shipping                |
| `ELASTICSEARCH_FLUSH_INTERVAL_MS`        | `1000`                                              | Log batch flush interval                                            |
| `ELASTICSEARCH_BATCH_SIZE`               | `100`                                               | Max log records per Elasticsearch bulk request                      |
| `THROTTLE_TTL_MS`                        | `60000`                                             | Rate-limit window                                                   |
| `THROTTLE_LIMIT`                         | `100`                                               | Requests per window per IP                                          |
| `APP_NAME`                               | `Fullstack API`                                     | Service name shown in `/`                                           |

Database variables are required for all DB-backed services (`auth-service`,
`employee-service`, `task-service`, `notification-service`, `report-service`); only
`api-gateway` does not connect to PostgreSQL. `DB_SYNCHRONIZE` defaults to `false`;
enable it explicitly only for local development or run a one-off schema sync after
pulling new columns (`report_jobs.recipients`, `email_deliveries.dedupe_key`,
`webhook_deliveries.generation`). In production `DB_SYNCHRONIZE=true` is rejected by env
validation along with mock payments/SMS/log mail, weak secrets, `CORS_ORIGIN=*`,
`WEBHOOK_ALLOW_HTTP=true` and `WEBHOOK_ALLOW_PRIVATE_HOSTS=true`.

`KAFKA_ENABLED=false` disables Kafka producer/consumers (services still start and log
`Kafka is disabled`, but outbox rows are not published); Compose forces it to `true`.

### Feature configuration

| Variable(s)                                                                                                                                                                                                 | Default / purpose                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_TRANSPORT`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`, `MAIL_REPLY_TO`                                                                                                      | `log`/`localhost`/`1025`; SMTP transport or log-only fallback (Compose uses Mailpit `mailpit:1025`).                                                                                                                                                                |
| `PUBLIC_APP_URL`, `EMAIL_UNSUBSCRIBE_SECRET`, `EMAIL_BATCH_SIZE`, `EMAIL_RATE_LIMIT_PER_SEC`, `EMAIL_MAX_RECIPIENTS`, `EMAIL_TEST_RATE_LIMIT_PER_HOUR`, `EMAIL_TRANSACTIONAL_RATE_LIMIT_PER_HOUR`           | `http://localhost:5173`, HMAC secret for unsubscribe links, batch size `50`, rate limit `10` msg/s, max recipients `1000`, test/transactional rate limits `20`/`60` per hour. Unsubscribe links use `PUBLIC_API_URL`.                                               |
| `SMS_PROVIDER`, `SMSRU_API_ID`, `SMSRU_FROM`, `SMS_SENDER_NAME`, `SMS_RATE_LIMIT_PER_SEC`, `SMS_DAILY_LIMIT`, `SMS_MAX_RECIPIENTS`, `SMS_TEST_RATE_LIMIT_PER_HOUR`, `SMS_TRANSACTIONAL_RATE_LIMIT_PER_HOUR` | `mock` or `smsru` (production requires `smsru` + `SMSRU_API_ID`); sender name, `5` msg/s, daily limit `1000`, max recipients `1000`, test/transactional rate limits `20`/`60` per hour. `SMS_TEST_MODE=true` keeps dev/test sends simulated; production rejects it. |
| `OTP_TTL_SECONDS`, `OTP_LENGTH`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_RATE_LIMIT_MAX`, `OTP_RATE_LIMIT_WINDOW_SECONDS`, `OTP_HMAC_SECRET`, `MFA_ENCRYPTION_KEY`                          | OTP TTL `600`, length `6`, max attempts `5`, resend cooldown `60`, rate limit `10` per `900` s, HMAC key for hashed codes, AES key for TOTP secrets.                                                                                                                |
| `MFA_CHALLENGE_TTL_SECONDS`, `MFA_TOTP_ISSUER`                                                                                                                                                              | Pre-auth challenge TTL `300`, TOTP issuer `Fullstack`.                                                                                                                                                                                                              |
| `FRONTEND_URL`, `OAUTH_STATE_TTL_SECONDS`, `OAUTH_CODE_TTL_SECONDS`                                                                                                                                         | `http://localhost:5173` redirect target, state/nonce TTL `600`, one-time exchange code TTL `60`.                                                                                                                                                                    |
| `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`, `OAUTH_GOOGLE_REDIRECT_URI`, `OAUTH_YANDEX_CLIENT_ID`, `OAUTH_YANDEX_CLIENT_SECRET`, `OAUTH_YANDEX_REDIRECT_URI`                                    | Provider credentials; empty credentials disable the provider in `/oauth/providers`. Redirect URIs default to the gateway callback paths.                                                                                                                            |
| `PAYMENT_PROVIDER`, `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY`, `YOOKASSA_API_URL`, `PAYMENT_RETURN_URL`, `PAYMENT_WEBHOOK_SECRET`                                                                           | `mock` or `yookassa`; YooKassa credentials/URL, return URL, HMAC secret for payment webhooks.                                                                                                                                                                       |
| `WEBHOOK_ENC_KEY`, `WEBHOOK_INCOMING_SECRET`, `WEBHOOK_INCOMING_SECRETS`, `WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS`                                                                                             | AES-256-GCM key for endpoint secrets, incoming HMAC secret / per-provider map, timestamp tolerance `300` s.                                                                                                                                                         |
| `WEBHOOK_MAX_ATTEMPTS`, `WEBHOOK_ALLOW_HTTP`, `WEBHOOK_ALLOW_PRIVATE_HOSTS`, `WEBHOOK_TIMEOUT_MS`                                                                                                           | Retry attempts `5`, HTTPS-only by default, private hosts blocked by default, request timeout `10000` ms.                                                                                                                                                            |
| `REPORT_STORAGE_DIR`, `REPORT_MAX_ROWS`, `REPORT_PRESIGN_TTL_SECONDS`, `REPORT_RETENTION_DAYS`                                                                                                              | `storage/reports` local fallback, max `10000` rows per report (hard cap `50000`), presigned download TTL `900` s, hourly retention cleanup `7` days. S3 uses the shared `S3_*` variables when configured.                                                           |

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
    otp/, oauth/, payments/, internal-reports/
    database/seeds/        idempotent seed service and CLI runner
  employee-service/src/
    app.module.ts, main.ts, health/
    departments/           CRUD with Redis cache invalidation
    employees/             CRUD, S3 images, HTTP + gRPC controller, internal report rows
  task-service/src/
    app.module.ts, main.ts, health/, grpc/
    tasks/                 CRUD, gRPC assignee validation/enrichment, outbox events, internal report rows
  notification-service/src/
    app.module.ts, main.ts, health/
    notifications/         Kafka consumers, notification REST/SSE, preferences, BullMQ retries/DLQ
    email/                 templates, campaigns, deliveries, suppressions, unsubscribe/webhooks
    sms/                   provider adapter, templates, campaigns, messages, opt-outs, webhooks
    webhooks/              outgoing endpoints/deliveries/events, incoming webhooks, SSRF/crypto
  report-service/src/
    app.module.ts, main.ts, health/
    reports/               jobs, schedules, data client, storage, PDF/XLSX/CSV generators, processor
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
  postgres/init/           creates auth_db, employee_db, task_db, notification_db, report_db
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
  `auth_test`, `employee_test`, `task_test`, `notification_test`, `report_test` ending
  in `_test`, schema built once and tables truncated before each spec file.
- **Builds** — `npm run build:gateway`, `build:auth`, `build:employee`, `build:task`,
  `build:notification`, `build:report`, or `build:all`; output entrypoints are
  `dist/apps/<service>/main.js`.
- **API response contracts** — `users`/`products v1`/`orders`/`payments`/`audit-logs`/`chat/messages`/
  `notifications`/`email`/`sms`/`webhooks`/`reports` use `{ data, meta }` for lists and
  `{ data }` for items; `products v2` uses `{ items, pagination }` / `{ item }`;
  `departments`/`employees`/`tasks` return `{ items, meta }` for lists and raw entities for
  items; employee image upload is multipart with field `image`. Tasks include a computed
  `assignedEmployee` summary when the assignee exists. Notifications SSE uses standard
  `event: notification|read|heartbeat` frames. Any change here must be synced with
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

| Public path / protocol                                                                                                                                                                                    | Target service         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `/api/v1/auth/*`, `/api/v1/users/*`, `/api/v1/audit-logs/*`, `/api/v1/products/*`, `/api/v2/products/*`, `/api/v1/orders/*`, `/api/v1/payments/*`, `/api/v1/chat/*`, `/api/v1/health/redis`, `/api/docs*` | `auth-service`         |
| `/api/v1/departments/*`, `/api/v1/employees/*`                                                                                                                                                            | `employee-service`     |
| `/api/v1/tasks/*`                                                                                                                                                                                         | `task-service`         |
| `/api/v1/notifications/*`, `/api/v1/notifications/stream` (SSE, no proxy timeout), `/api/v1/email/*`, `/api/v1/sms/*`, `/api/v1/webhooks/*`                                                               | `notification-service` |
| `/api/v1/reports/*` (60 s proxy timeout)                                                                                                                                                                  | `report-service`       |
| `/socket.io` (HTTP polling + WebSocket upgrade)                                                                                                                                                           | `auth-service`         |
| `/`, `/health`, `/metrics`                                                                                                                                                                                | `api-gateway` (own)    |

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
employee: DB/Redis/Kafka; task: DB/Redis/Kafka; notification: DB/Redis/Kafka;
report: DB/Redis/storage).

### Authentication

| Method | Path                    | Auth | Description                       |
| ------ | ----------------------- | ---- | --------------------------------- |
| POST   | `/api/v1/auth/register` | —    | Register a user and receive a JWT |
| POST   | `/api/v1/auth/login`    | —    | Sign in with password or OTP/MFA  |
| POST   | `/api/v1/auth/refresh`  | —    | Rotate refresh token              |
| POST   | `/api/v1/auth/logout`   | JWT  | Revoke refresh token              |
| GET    | `/api/v1/auth/me`       | JWT  | Current user from the token       |

Send the token as `Authorization: Bearer <accessToken>`.

When MFA is enabled, `POST /api/v1/auth/login` returns
`{ mfaRequired: true, challengeToken }`; exchange it with
`POST /api/v1/auth/mfa/verify { challengeToken, code }` for the normal auth response.

#### OTP and MFA

| Method | Path                       | Auth | Description                                                                                                    |
| ------ | -------------------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/otp/request` | —    | Request code (`channel: email\|sms`, `purpose: login\|email_verify\|phone_verify`); dev/test returns `devCode` |
| POST   | `/api/v1/auth/otp/verify`  | —    | Verify code; `login` issues tokens, other purposes return `{ verified: true, purpose }`                        |
| GET    | `/api/v1/auth/mfa/status`  | JWT  | MFA enabled state                                                                                              |
| POST   | `/api/v1/auth/mfa/setup`   | JWT  | Generate TOTP secret/otpauth URL/QR code                                                                       |
| POST   | `/api/v1/auth/mfa/enable`  | JWT  | Confirm TOTP code and enable MFA                                                                               |
| POST   | `/api/v1/auth/mfa/disable` | JWT  | Disable MFA with current TOTP code (+ password when `passwordSet=true`)                                        |
| POST   | `/api/v1/auth/mfa/verify`  | —    | Exchange pre-auth MFA challenge for JWT tokens                                                                 |

OTP codes are stored in Redis as HMAC hashes with TTL, attempt counters and IP/cooldown
rate limits. Login OTP delivery goes through `notification-service` (email or SMS);
email/phone verification is supported for the email/SMS channels.

#### OAuth 2.0 (Google, Yandex)

| Method | Path                                    | Auth | Description                                                                                                                                                        |
| ------ | --------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/v1/auth/oauth/providers`          | —    | Configured providers and `enabled` flags                                                                                                                           |
| GET    | `/api/v1/auth/oauth/:provider/start`    | —    | Redirect to provider with PKCE/state/nonce + httpOnly `oauth_state` cookie                                                                                         |
| GET    | `/api/v1/auth/oauth/:provider/callback` | —    | Handle callback (cookie/state check), redirect to `${FRONTEND_URL}/oauth/callback?code=...` or `/profile?oauthLinked=<provider>` / `?oauthError=...` for link flow |
| POST   | `/api/v1/auth/oauth/:provider/link`     | JWT  | Start linking a provider to current user, returns `{ data: { url } }`                                                                                              |
| POST   | `/api/v1/auth/oauth/:provider/exchange` | —    | Exchange one-time code for auth tokens or `{ mfaRequired, challengeToken }`                                                                                        |
| GET    | `/api/v1/auth/oauth/accounts`           | JWT  | Linked provider accounts                                                                                                                                           |
| DELETE | `/api/v1/auth/oauth/accounts/:provider` | JWT  | Unlink a provider (keeps at least one sign-in method, Redis-serialized)                                                                                            |

State is bound to an httpOnly cookie and verified in constant time; Yandex email is treated
as unverified and auto-linking to an existing email requires a verified email. One record
per provider per user.

### Payments

| Method | Path                                  | Roles          | Description                                                                                                                                                                                            |
| ------ | ------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST   | `/api/v1/payments`                    | Any            | Create payment for own pending order; `Idempotency-Key` supported                                                                                                                                      |
| GET    | `/api/v1/payments`                    | Any            | List payments (own; admin/manager all), filters `status`, `orderId`                                                                                                                                    |
| GET    | `/api/v1/payments/:id`                | Any            | Payment details (ownership enforced)                                                                                                                                                                   |
| POST   | `/api/v1/payments/:id/refund`         | Admin, Manager | Full/partial refund, `Idempotency-Key` supported                                                                                                                                                       |
| POST   | `/api/v1/payments/:id/mock/confirm`   | Any            | Confirm mock payment (mock provider only; owner or staff)                                                                                                                                              |
| POST   | `/api/v1/payments/webhooks/:provider` | —              | Provider webhook (raw body required): `mock` HMAC via `x-payment-webhook-signature`; `yookassa` re-verified via `getPayment` + local amount/currency checks; handles `payment.*` and `refund.succeeded | canceled` |

States: `pending → waiting_for_capture → succeeded`, plus `canceled` and refund states.
Confirmation updates the payment and order (`PAID`) atomically, sends an internal
notification only on a real status transition, and repeated provider webhooks are
idempotent. Payment creation serializes per order (pessimistic lock); a provider error marks
the payment `failed` and clears the idempotency key. Refunds lock the payment row, count
committed refunds and clear the key on failure. Cancelling an order cancels pending payments
and refunds captured ones. Mock provider is rejected in production.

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

### Notifications

All routes require JWT; gateway injects `x-user-id`/`x-user-role` to `notification-service`.

| Method | Path                                 | Description                                                       |
| ------ | ------------------------------------ | ----------------------------------------------------------------- |
| GET    | `/api/v1/notifications`              | List own notifications, filters `unreadOnly`, `type`, pagination  |
| GET    | `/api/v1/notifications/unread-count` | `{ data: { count } }`                                             |
| GET    | `/api/v1/notifications/preferences`  | Channel preferences (`email`, `sms`, `in_app`, ...)               |
| PATCH  | `/api/v1/notifications/preferences`  | Upsert list of `{ type, channel, enabled }`                       |
| GET    | `/api/v1/notifications/stream`       | SSE stream; events `notification`, `read`, `heartbeat` every 15 s |
| PATCH  | `/api/v1/notifications/:id/read`     | Mark own notification read                                        |
| POST   | `/api/v1/notifications/read-all`     | Mark all own notifications read                                   |
| DELETE | `/api/v1/notifications/:id`          | Delete own notification                                           |

SSE goes through the gateway without a proxy timeout (`timeoutMs: 0`) with
`Cache-Control: no-cache` and `X-Accel-Buffering: no`; the frontend consumes it via
`fetch` + `ReadableStream` (not EventSource, to attach the Bearer token and refresh on 401).

### Email

Admin/manager endpoints (`/api/v1/email`): templates CRUD (`GET/POST /templates`,
`PATCH/DELETE /templates/:id`); campaigns (`GET/POST /campaigns`,
`DELETE /campaigns/:id`, `POST /campaigns/:id/test`, `POST /campaigns/:id/send`,
`POST /campaigns/:id/cancel`, `GET /campaigns/:id/deliveries?status=`); suppressions
(`GET/POST /suppressions`, `DELETE /suppressions/:id`). Public endpoints:
`GET /unsubscribe?token=` previews/validates the signed token, `POST /unsubscribe` performs
the opt-out (RFC 8058 one-click, token from query or body; links use `${PUBLIC_API_URL}`),
and `POST /webhooks/:provider` requires raw body + `x-email-webhook-signature` HMAC.
Templates support Handlebars variables and MJML rendering; delivery is queued via BullMQ
with rate limiting, suppression checks, dev log transport / SMTP transport, and provider
status updates. Campaigns are claimed atomically (`draft|scheduled → sending`), deliveries
can be `cancelled`, `:id/test` and transactional sends have per-hour rate limits, and
transactional sends support `dedupeKey`. `EMAIL_MAX_RECIPIENTS` caps campaign size.

### SMS

Admin/manager endpoints (`/api/v1/sms`): templates CRUD (`/templates`), campaigns
(`/campaigns`, `:id/test`, `:id/send`, `:id/cancel`, `:id/messages`), messages
(`GET /messages`), opt-outs (`GET/POST /opt-outs`, `DELETE /opt-outs/:id`), and public
`POST /webhooks/:provider` (raw body required). Phone numbers are normalized with
`libphonenumber-js`; `SMS_PROVIDER=mock` simulates delivery locally, `smsru` calls the
provider REST API (in production `mock` and `SMS_TEST_MODE=true` are rejected). Opted-out
numbers are skipped; provider callbacks update message statuses. Messages can be `cancelled`,
segments are counted per GSM 03.38/UCS-2, `:id/test` and transactional sends are rate-limited,
`SMS_MAX_RECIPIENTS` caps campaigns, and transactional sends support `dedupeKey`.

### Webhooks

Admin-only management under `/api/v1/webhooks`:
`GET/POST /endpoints`, `GET/PATCH/DELETE /endpoints/:id`,
`POST /endpoints/:id/test`, `POST /endpoints/:id/rotate-secret`,
`GET /deliveries`, `GET /deliveries/:id`, `POST /deliveries/:id/retry`,
`GET /events`. Secrets are AES-256-GCM encrypted at rest; endpoint secrets are shown
once on creation/rotation. Outgoing deliveries are signed with
`x-webhook-signature`/`x-webhook-timestamp` (HMAC-SHA256 over `timestamp.rawBody`),
retried with exponential delays via BullMQ, and blocked against SSRF (HTTPS-only by
default, DNS/IP validation and IP pinning, no redirects, 64 KB response cap, private/reserved
IPv4/IPv6 ranges, zone IDs). Delivery execution is serialized by a Redis lock and checks
`generation` (incremented on retry, returned by `POST /deliveries/:id/retry`); malformed
deliveries go to `webhook:dlq:malformed:*`. Incoming provider events: public
`POST /api/v1/webhooks/incoming/:provider` requires raw body, `[a-z0-9_-]{1,64}` provider,
`x-webhook-timestamp` + `x-webhook-signature` (`sha256=HMAC(secret, "timestamp.rawBody")`,
secret per provider from `WEBHOOK_INCOMING_SECRETS` or shared `WEBHOOK_INCOMING_SECRET`),
deduplicated by `(provider, providerEventId)`. Internal dispatch:
`POST /api/internal/webhooks/events` with `x-internal-token`.

### Reports

All routes require JWT (`x-user-id`/`x-user-role` from the gateway). Only `admin`/`manager`
are allowed (`user` receives `403`). `manager` can work only with `orders|products|tasks` and
sees only own jobs/schedules; `admin` sees all types (`payments|audit|employees` included) and
all jobs.

| Method | Path                                | Description                                                                                |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| POST   | `/api/v1/reports/jobs`              | Queue report (`type`, `format`, `params`), returns `202 { data: job }`                     |
| GET    | `/api/v1/reports/jobs`              | List own jobs (admin all), filters `status`, `type`                                        |
| GET    | `/api/v1/reports/jobs/:id`          | Job status/progress (`queued`, `processing`, `completed`, `failed`, `canceled`)            |
| GET    | `/api/v1/reports/jobs/:id/download` | Stream local file or redirect to S3 presigned URL (`Content-Disposition` with `filename*`) |
| DELETE | `/api/v1/reports/jobs/:id`          | Cancel/delete job and remove stored file                                                   |
| GET    | `/api/v1/reports/schedules`         | List report schedules (max 20 per user)                                                    |
| POST   | `/api/v1/reports/schedules`         | Create cron schedule (UTC, `cron-parser` validation)                                       |
| PATCH  | `/api/v1/reports/schedules/:id`     | Update schedule (`type`, `format`, `cron`, `params`, `recipients`, `enabled`)              |
| DELETE | `/api/v1/reports/schedules/:id`     | Delete schedule                                                                            |

Report types: `orders`, `products`, `payments`, `audit`, `employees`, `tasks`.
Formats: `pdf` (`pdfmake`), `xlsx` (`exceljs`), `csv`. Jobs are rate-limited (10/min,
Redis fail-closed `503` on errors) and processed by BullMQ (`jobId = report-job-<jobId>`,
concurrency 2); scheduled jobs run under a Redis lock and enqueue the same pipeline.
Completed reports with `recipients` are emailed via the internal email endpoint. Hourly
retention cleanup removes files older than `REPORT_RETENTION_DAYS`. Max rows are clamped by
`REPORT_MAX_ROWS` and hard limit `50000`. Data is fetched from source services over internal
HTTP (`x-internal-token`), never by reading another service's database.

### Internal endpoints

Version-neutral, require `x-internal-token: INTERNAL_API_KEY`:
`GET /api/internal/reports/{orders,products,payments,audit,users}` (auth),
`GET /api/internal/reports/employees` (employee),
`GET /api/internal/reports/tasks` (task),
`GET /api/internal/users/audience` (auth notification audience lookup),
`POST /api/internal/notifications` (notification transactional creation),
`POST /api/internal/webhooks/events` (notification outgoing dispatch).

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
- Payments: `status`, `orderId`
- Notifications: `unreadOnly`, `type`
- Email deliveries: `status`; webhook deliveries: `endpointId`, `eventType`, `status`
- Report jobs: `status`, `type`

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
- Gateway validates JWTs and forwards identity only via trusted headers (`x-user-id`,
  `x-user-role`, `x-user-email`, `x-user-name`); client-supplied identity, `x-internal-token`,
  `x-forwarded-for`, `x-real-ip`, `forwarded` and hop-by-hop headers are stripped before
  proxying, and the gateway sets `X-Forwarded-For` from the socket address. Non-canonical or
  traversal paths are rejected with `400` before routing.
- Domain services and the employee gRPC server require `x-internal-token` matching
  `INTERNAL_API_KEY` (constant-time) for trusted internal calls; external calls still require
  Bearer JWT. Internal tokens are validated without fallback to other secrets.
- Role and ownership checks on restricted resources.
- Helmet security headers and `x-powered-by` disabled.
- Configurable CORS allowlist; Socket.IO CORS uses the same allowlist.
- Rate limiting (global plus stricter login/register/OTP/report limits backed by Redis).
- OTP codes: HMAC-hashed in Redis with TTL/attempt/rate limits; never logged.
- MFA: TOTP via `otplib`, encrypted secret at rest (`MFA_ENCRYPTION_KEY`), short-lived
  pre-auth challenge required for password, OTP and OAuth logins; disabling requires current
  code plus password when `passwordSet=true` (OAuth-only users need only the code).
- OAuth 2.0: PKCE + state + nonce, state bound to httpOnly `oauth_state` cookie, Google OIDC
  (`openid-client`) and Yandex OAuth2 adapter; one-time code exchange; callback never puts
  provider tokens in the frontend URL; provider linking via `/oauth/:provider/link`.
- Payments: YooKassa webhooks verified via provider API (HMAC only for mock), idempotency
  keys, atomic order/payment state transitions, refund limits, order cancellation triggers
  payment cancel/refund.
- Email/SMS/provider webhooks: raw-body signature verification, signed unsubscribe tokens
  with GET preview/POST one-click, incoming webhook timestamp tolerance.
- Outgoing webhooks: AES-256-GCM encrypted secrets, HMAC signatures, SSRF protection
  (DNS/IP validation + pinned connection, HTTPS-only by default, no redirects, response
  size cap), timestamp tolerance.
- Environment validation at boot; production refuses example/weak secrets, `DB_SYNCHRONIZE=true`,
  mock payment/SMS/log mail providers, `CORS_ORIGIN=*`, `WEBHOOK_ALLOW_HTTP=true` and
  `WEBHOOK_ALLOW_PRIVATE_HOSTS=true`.

## Documentation

- Swagger UI: `http://localhost:3010/api/docs` (proxied by the gateway to `auth-service`)
- OpenAPI JSON: `http://localhost:3010/api/docs-json`
- Direct service docs: auth `:3003/api/docs`, employee `:3002/api/docs`,
  task `:3004/api/docs`, notification `:3005/api/docs`, report `:3006/api/docs`.

Both v1 and v2 routes appear in the document, with bearer authentication configured.
Feature architecture/skills live in `.agents/skills/<feature>/SKILL.md` and
`docs/features-spec.md` in the repository root.

## Tests

```bash
npm test          # unit tests (gateway, outbox, gRPC, notifications, OTP/MFA, OAuth, payments, email/SMS, webhooks, reports)
npm run test:e2e  # e2e suite against PostgreSQL/Redis (auth, gateway, CRM, notifications/email/SMS/webhooks, reports)
npm run test:cov  # coverage
npm run build:all # build all six services to dist/apps/<service>/main.js
```

E2E tests use dedicated databases `auth_test`, `employee_test`, `task_test`,
`notification_test` and `report_test` (created automatically by global setup, schema built
once), truncate tables before each spec file and run sequentially. They must never be
pointed at development databases. Auth e2e specs boot `AuthAppModule` with its
database/schema and clear Redis login-throttle keys; gateway e2e specs proxy to an
in-process fake upstream to verify pass-through, header stripping, JWT identity injection,
502 behavior, health aggregation and 404 handling. Notification e2e runs with log email
transport, mock SMS/payment providers and local Redis; report e2e overrides the report
data client and uses local storage fallback when S3 is not configured.

Covered flows include registration/login, invalid tokens, role enforcement, user admin
safeguards, product CRUD in v1/v2, filtering/search/sorting/pagination, order ownership,
transactional stock rollback, cancellation, status transitions, audit events, CORS, error
format, generated Swagger docs, chat REST validation/pagination and Socket.IO auth,
broadcasts, presence, typing, REST-to-socket broadcast and token-expiry disconnects;
OTP request/verify, MFA setup/enable/login challenge/verify/disable, OAuth providers/
callback/exchange errors, payments create/idempotency/mock confirm/refund/order paid/signed
webhook dedupe, internal report endpoints, notifications REST/preferences/SSE, email
templates/campaigns/deliveries, SMS templates/opt-outs/campaign delivery, webhook CRUD/
rotate/test/deliveries/events/incoming dedupe, report jobs (XLSX/PDF/CSV), ownership and
schedules; plus gateway proxy behavior, outbox locking/retry queries, employee gRPC
metadata/deadline/error mapping and notification idempotency/retry/DLQ handling.

## Observability

### Prometheus, Grafana, Kafka UI, Elasticsearch and Kibana

Docker Compose starts Kafka UI (`http://localhost:8080`), Mailpit UI
(`http://localhost:8025`), MinIO console (`http://localhost:9001`, `minioadmin` /
`minioadmin`), Prometheus (`http://localhost:9090`), Grafana
(`http://localhost:3001`, `admin` / `admin`), Elasticsearch (`http://localhost:9200`)
and Kibana (`http://localhost:5601`). Detailed instructions and troubleshooting live in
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
