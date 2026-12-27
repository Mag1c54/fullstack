# Backend SKILL — контракт для frontend-консоли

Документ для агентов, меняющих backend API, которое потребляет `frontend/`
(React-консоль проверки эндпоинтов). Основные правила NestJS — в `backend/AGENTS.md`.

## Базовое

- Базовый URL: `http://localhost:3010` (API Gateway), префикс `/api`, версия в пути:
  `/api/v1/...`, `/api/v2/...`.
- Gateway проксирует домены на независимые сервисы (`auth-service` `:3003`,
  `employee-service` `:3002` (gRPC `:50051`), `task-service` `:3004`,
  `notification-service` `:3005`, `report-service` `:3006`),
  передаёт body/status/заголовки downstream без изменений (включая `401`/`409`),
  возвращает `502` только при сетевой ошибке до сервиса. `X-Trace-Id`/`X-Request-Id`
  проходят через HTTP → gRPC → Outbox → Kafka → BullMQ. Gateway проверяет JWT и
  прокидывает downstream только доверенную identity (`x-user-id|role|email|name`);
  клиентские `x-user-*`, `x-internal-token`, `x-forwarded-for`, `x-real-ip` и `forwarded`
  затираются, а `X-Forwarded-For` строится из реального IP сокета (gateway всегда
  работает с `trust proxy = 0`; число доверенных прокси для остальных сервисов задаёт
  `TRUST_PROXY`, по умолчанию `0`). До роутинга отклоняются `400` неканонические пути:
  `..`, URL-encoded traversal (`%2e`, `%2f`, `%5c`), `//`, `\`, NUL; SSE-пути матчатся
  с учётом trailing slash. `POST /api/v1/payments/*`, `/api/v1/auth/oauth|otp|mfa`
  уходят в `auth-service`; `/api/v1/notifications/*` (включая SSE `/stream` без таймаута),
  `/api/v1/email/*`, `/api/v1/sms/*`, `/api/v1/webhooks/*` — в `notification-service`;
  `/api/v1/reports/*` — в `report-service` (таймаут прокси 60 s). Raw body сохраняется для
  подписанных webhook-эндпоинтов (`rawBody: true`).
- Version-neutral на gateway: `GET /` (метаданные и адреса сервисов, включая `report`), `GET /health`
  (агрегированный Terminus: `200`/`503`, карта `services`), `GET /metrics` (Prometheus,
  без авторизации/префикса/троттлинга). Swagger UI и `/api/docs-json` проксируются в
  `auth-service`; у каждого сервиса есть собственный `/health`.
- Auth: `Authorization: Bearer <accessToken>`.
  `POST /api/v1/auth/login|register|refresh` → `{ accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user }`
  (`user` содержит `phone: string | null` и `passwordSet: boolean`). При включённой MFA
  `login` возвращает `{ mfaRequired: true, challengeToken }` (обмен — `mfa/verify`).
  `POST /api/v1/auth/logout` (JWT) отзывает refresh-токен.
  `POST /api/v1/auth/forgot-password` → `{ message, devCode? }` (`devCode` только в development/test;
  код уходит через `notification-service`, ответ не содержит `code`) и `reset-password` →
  `{ success: true }`; оба ограничены 10 запросами за 15 минут на IP, код сброса живёт 10 минут
  и аннулируется после 5 неверных попыток.
- OTP/MFA (модуль `otp` в `auth-service`, Redis + HMAC-хеш + TTL/попытки/лимиты):
  `POST /api/v1/auth/otp/request` (public) `{ channel: 'email'|'sms', purpose: 'login'|'email_verify'|'phone_verify', email?, phone? }`
  → `{ message, devCode? }` (dev/test; доставка через `notification-service`; для `login`
  пользователь ищется по `email`, SMS идёт на `user.phone` из БД);
  `POST /api/v1/auth/otp/verify` (public) `{ channel, purpose, code, email?, phone? }` → `AuthResponse`
  либо `{ mfaRequired: true, challengeToken }` при включённой MFA для `login`,
  иначе `{ verified: true, purpose }`. При включённой MFA `POST /api/v1/auth/login` возвращает
  `{ mfaRequired: true, challengeToken }`, обмен — `POST /api/v1/auth/mfa/verify { challengeToken, code }` → `AuthResponse`.
  Управление MFA (JWT): `GET /auth/mfa/status`, `POST /auth/mfa/setup` (секрет/otpauth/QR),
  `POST /auth/mfa/enable { code }`, `POST /auth/mfa/disable { password?, code }` (`password`
  обязателен только при `passwordSet=true`, для OAuth-профиля — только код).
- OAuth 2.0 (`oauth` в `auth-service`, Google OIDC `openid-client` + Yandex OAuth2, PKCE/state/nonce):
  `GET /api/v1/auth/oauth/providers` (public) → `{ data: [{ provider, enabled, ... }] }`;
  `GET /api/v1/auth/oauth/:provider/start` → 302 на провайдера и httpOnly cookie `oauth_state`
  (path `/api/v1/auth/oauth`), state хранится в Redis и сверяется с cookie в callback;
  callback редиректит на `${FRONTEND_URL}/oauth/callback?code=...&provider=...` (ошибка неактивного
  аккаунта — `oauthError=account_disabled`); `POST /api/v1/auth/oauth/:provider/exchange { code }` →
  `AuthResponse` либо `{ mfaRequired: true, challengeToken }`; для привязки к текущему
  пользователю `POST /api/v1/auth/oauth/:provider/link` (JWT) → `{ data: { url } }`, после
  callback — редирект на `${FRONTEND_URL}/profile?oauthLinked=<provider>` или `?oauthError=<code>`
  (`account_disabled`, `oauth_already_linked`, `account_exists_link_required`, `provider_error`);
  `GET /api/v1/auth/oauth/accounts`, `DELETE /api/v1/auth/oauth/accounts/:provider` (JWT, отвязка
  сериализована Redis-локом). Yandex email считается неподтверждённым (`emailVerified=false`),
  авто-привязка к существующему email — только при подтверждённом email; одна запись на
  провайдера на пользователя. OAuth-пользователь без пароля имеет `passwordSet=false`;
  нельзя отвязать последний способ входа.
- Платежи (`payments` в `auth-service` рядом с `orders`): `POST /api/v1/payments { orderId }` (JWT,
  заголовок `Idempotency-Key`) → `pending`/ссылка провайдера (mock провайдер только в dev;
  в production обязателен `PAYMENT_PROVIDER=yookassa` и ключи); создание сериализуется
  pessimistic-локом заказа, при ошибке провайдера платёж помечается `failed`, `idempotencyKey`
  очищается; `GET /api/v1/payments` (`status`, `orderId`; пользователь видит свои, admin/manager — все),
  `GET /api/v1/payments/:id`, `POST /api/v1/payments/:id/mock/confirm` (mock; владелец или staff),
  `POST /api/v1/payments/:id/refund { amountMinor?, reason? }` (admin/manager, `Idempotency-Key`;
  платёж лочится, committed-возвраты учитываются, при ошибке `failed` + ключ очищается),
  `POST /api/v1/payments/webhooks/:provider` (public, raw body обязателен: для `mock` —
  HMAC `x-payment-webhook-signature` по raw body; для `yookassa` подпись не требуется, состояние
  перепроверяется через API провайдера `getPayment` и сверяется с локальными payment/amount/currency;
  поддержаны `payment.*` и `refund.succeeded|canceled`). Отмена заказа отменяет pending-платежи
  и запускает возврат уже списанных; успешный платёж атомарно переводит заказ в `paid`, а
  финальные статусы платежа не откатываются; internal notification отправляется только при
  реальном переходе статуса.
- Ошибки единые: `{ statusCode, error, message: string | string[], path, method, timestamp, requestId, traceId }`.
- CORS: `CORS_ORIGIN` (в dev `*` или `http://localhost:5173`). При `*` credentials отключены; для явного allow-list — включены. Vite проксирует `/api`, `/health` и `/socket.io` (WebSocket) на `:3010`. В CORS разрешён заголовок `Idempotency-Key`.
- Real-time: Socket.IO namespace `/chat`, path `/socket.io` (gateway проксирует polling и WebSocket upgrade в `auth-service`). Handshake: `auth: { token: <accessToken> }` (или `Authorization: Bearer <token>`). Токен проверяется JWT + активность пользователя; при истечении токена сокет принудительно отключается, деактивированный пользователь теряет доступ. CORS сокетов использует тот же `CORS_ORIGIN`.
  Уведомления используют не Socket.IO, а SSE: `GET /api/v1/notifications/stream` (JWT; gateway `timeoutMs: 0`)
  с событиями `event: notification` (`NotificationStreamPayload` + `unreadCount`), `event: read`
  (`{ id, readAt }`) и `event: heartbeat` каждые 15 с; frontend читает поток через `fetch` + `ReadableStream`.
- Межсервисное взаимодействие: `task-service` валидирует/обогащает назначенного сотрудника через gRPC `EmployeeService` (`libs/contracts/grpc/employee/employee.proto`, metadata `x-internal-token` + `x-trace-id`, deadline `2000ms`); `NOT_FOUND → 404`, `DEADLINE_EXCEEDED`/`UNAVAILABLE → 503`, прочие ошибки → `502`. Ответы задач содержат вычисляемое поле `assignedEmployee` (сводка сотрудника), если сотрудник найден; при недоступности employee-service чтение деградирует без ошибки.
- События: `employee-service` и `task-service` пишут `OutboxEvent` в транзакции с мутацией и публикуют в Kafka версионированные топики `employee.created|updated|deleted.v1` и `task.created|updated|deleted.v1` (плюс `*.retry.1..3` и `*.dlq`, 3 партиции; автосоздание топиков в Kafka выключено).
  Outbox-поллер забирает строки с блокировкой `pessimistic_write` + `SKIP LOCKED` и сортировкой по `"createdAt"`. Конверт: `{ eventId, eventType, version, occurredAt, traceId, payload }`.
- Уведомления: `notification-service` читает base/retry/DLQ топики, дедуплицирует через Redis
  `SET NX` (`notification:event:<eventId>`), ставит BullMQ job с детерминированным
  `jobId = notification-event-<eventType>-<eventId>-a<attempt>` (без `:`); retry выполняется
  отложенным BullMQ job (`delay`), а не `sleep`; ошибки доставки уходят в `retry.1..3`, после
  исчерпания — в `*.dlq` с записью в Redis `notification:dlq:<eventId>`, malformed/out-of-range
  сообщения пишутся в `notification:dlq:malformed:<sha256>` (причина ошибки сохраняется, повторное
  чтение DLQ её не перезаписывает) и логом. In-app уведомления хранятся в `notification_db`
  (notification + delivery в одной транзакции, unique `dedupeKey`) и доступны через
  `GET /api/v1/notifications` (`{ data, meta }`, фильтры `unreadOnly`, `type`), `GET /unread-count`,
  `GET/PATCH /preferences` (upsert, до 100 записей), `PATCH /:id/read`, `POST /read-all`, `DELETE /:id`.
  Internal-создание: `POST /api/internal/notifications` (`x-internal-token`).
- Email (`notification-service`, `/api/v1/email`, admin/manager): CRUD шаблонов (`/templates`) и кампаний
  (`/campaigns`, `:id/test`, `:id/send`, `:id/cancel`, `:id/deliveries?status=`), suppression-лист
  (`/suppressions`); публичные `GET|POST /unsubscribe?token=`: `GET` только проверяет подпись и
  возвращает `{ valid: true, email }`, `POST` отписывает (RFC 8058 one-click; токен из query или
  тела), ссылка в письмах ведёт на `${PUBLIC_API_URL}/api/v1/email/unsubscribe?token=...`,
  письма содержат `List-Unsubscribe`/`List-Unsubscribe-Post`; `POST /webhooks/:provider` требует
  raw body и HMAC `x-email-webhook-signature`. Шаблоны — Handlebars + MJML; отправка через BullMQ,
  SMTP/Mailpit или `MAIL_TRANSPORT=log` в dev/test; статусы доставок включают `cancelled`;
  кампании claim-ятся атомарно (`draft|scheduled → sending`), `:id/send` идемпотентен,
  `:id/test` и транзакционные письма ограничены rate limit, транзакционные поддерживают `dedupeKey`.
- SMS (`notification-service`, `/api/v1/sms`, admin/manager): шаблоны, кампании (`:id/test`, `:id/send`,
  `:id/cancel`, `:id/messages`), сообщения (`GET /messages`), opt-outs (`GET/POST /opt-outs`,
  `DELETE /opt-outs/:id`), публичный `POST /webhooks/:provider` (raw body обязателен). Провайдер
  `smsru` или `mock` (`SMS_PROVIDER`; в production обязателен `smsru` + `SMSRU_API_ID`,
  `SMS_TEST_MODE=false`), телефоны нормализуются `libphonenumber-js`, opt-out номера пропускаются;
  статусы сообщений включают `cancelled`; сегменты считаются по GSM 03.38 / UCS-2, rate limit
  на `:id/test` и транзакционные SMS, транзакционные поддерживают `dedupeKey`.
- Webhooks (`notification-service`): admin-only `/api/v1/webhooks/endpoints` (CRUD, `:id/test`,
  `:id/rotate-secret`), `/deliveries` (`GET`, `:id`, `:id/retry`), `/events`; секреты AES-256-GCM,
  исходящие подписи HMAC и SSRF-защита (включая private/reserved ranges, IPv6, zone-id, DNS pinning);
  публичный входящий `POST /api/v1/webhooks/incoming/:provider` требует `rawBody`, провайдер
  `[a-z0-9_-]{1,64}`, `x-webhook-timestamp` + `x-webhook-signature`
  (`sha256=HMAC(secret, "${timestamp}.${rawBody}")`), secret выбирается из `WEBHOOK_INCOMING_SECRETS`
  по провайдеру или общего `WEBHOOK_INCOMING_SECRET`, дедупликация `(provider, providerEventId)`;
  доставка сериализуется Redis-локом и проверяет `generation` (retry инкрементирует поколение),
  malformed доставки пишутся в `webhook:dlq:malformed:*`; `POST /deliveries/:id/retry` возвращает
  `WebhookDelivery` с новым `generation`.
- Отчёты (`report-service`, `/api/v1/reports`, JWT; только `admin`/`manager`, `user` → 403;
  `manager` работает только с типами `orders|products|tasks` и видит свои jobs/schedules, `admin` —
  все типы и все jobs): `POST /jobs` (202) `{ type: orders|products|payments|audit|employees|tasks,
format: pdf|xlsx|csv, params?: { dateFrom, dateTo, status, category, action, role,
userId, departmentId, assignedEmployeeId } }`; `GET /jobs?status&type`, `GET /jobs/:id`,
  `GET /jobs/:id/download` (локальный поток или 302 на S3 presigned URL), `DELETE /jobs/:id`;
  `GET/POST /schedules`, `PATCH/DELETE /schedules/:id` (cron UTC, `recipients[]`, `enabled`;
  до 20 расписаний на пользователя). Завершённые отчёты с `recipients` отправляются по email через
  внутренний email endpoint; `DELETE` во время генерации отменяет job и удаляет файл; retention
  cleanup раз в час удаляет файлы старше `REPORT_RETENTION_DAYS`. Данные source-сервисов читаются
  только через internal HTTP `/api/internal/reports/*` с `x-internal-token`; jobs в BullMQ
  (`jobId = report-job-<jobId>`, concurrency 2) с rate limit 10/мин (fail-closed 503),
  max rows ограничен `REPORT_MAX_ROWS` и `REPORT_MAX_ROWS_LIMIT=50000`; расписания запускаются
  под Redis-локом `report:schedules:lock`.
- Внутренние эндпоинты (version-neutral, `x-internal-token`): `/api/internal/reports/{orders,products,payments,audit,users}`
  (auth), `/api/internal/reports/employees` (employee), `/api/internal/reports/tasks` (task),
  `/api/internal/users/audience` (auth), `/api/internal/notifications`, `/api/internal/webhooks/events` (notification).

## Обёртки ответов (важно для фронта!)

| Контроллер                                                         | List                    | Item / mutation                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`, `products v1`, `orders`, `audit-logs`, `chat/messages`    | `{ data, meta }`        | `{ data }`                                                                                                                                                                                                                                               |
| `products v2`                                                      | `{ items, pagination }` | `{ item }`                                                                                                                                                                                                                                               |
| `auth/me`                                                          | —                       | `{ data }`                                                                                                                                                                                                                                               |
| `departments`, `employees`, `tasks`                                | `{ items, meta }`       | **сырой объект/массив без обёртки**                                                                                                                                                                                                                      |
| `employees/:id/image` POST/DELETE                                  | —                       | `{ employee, image }` / `{ employee, image: null }`                                                                                                                                                                                                      |
| `tasks` DELETE, `employees` DELETE                                 | —                       | `{ deleted: true, id }`                                                                                                                                                                                                                                  |
| `auth/forgot-password`                                             | —                       | `{ message, devCode? }` (код в development/test)                                                                                                                                                                                                         |
| `notifications`, `email`, `sms`, `webhooks`, `payments`, `reports` | `{ data, meta }`        | `{ data }` (кроме `auth/login`/`otp/verify` `login` и `oauth/:provider/exchange` → `AuthResponse \| { mfaRequired: true, challengeToken }`; `mfa/verify` → `AuthResponse`; `reports/jobs` POST → `202 { data }`; `reports/jobs/:id/download` — файл/302) |
| `otp/request`, `mfa/*`                                             | —                       | `{ message, devCode? }` / `{ data }`                                                                                                                                                                                                                     |
| `oauth/providers`, `oauth/accounts`                                | —                       | `{ data: [...] }`; `oauth/:provider/link` → `{ data: { url } }`; `oauth/:provider/exchange` → `AuthResponse \| MfaChallenge`                                                                                                                             |
| `notifications/stream`                                             | SSE                     | `event: notification \| read \| heartbeat`                                                                                                                                                                                                               |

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
  `employee-service`, `task-service`, `notification-service`, `report-service` (только gateway публикует
  `3010`), `postgres` (БД `auth_db`, `employee_db`, `task_db`, `notification_db`, `report_db`),
  `redis`, `zookeeper`, `kafka` + `kafka-init`, Kafka UI `:8080` (cluster `local`,
  `kafka:29092`), Mailpit SMTP `:1025` / UI `:8025`, MinIO S3 `:9000` / console `:9001`,
  Prometheus `:9090` (target `api-gateway:3010`), Grafana `:3001` (`admin`/`admin`,
  provisioned datasource `http://prometheus:9090` и dashboard `NestJS Overview`),
  Elasticsearch `:9200`, Kibana `:5601`. Подробнее — `backend/docs/monitoring-and-logging.md`.
  В Compose для сервисов заданы `ELASTICSEARCH_URL=http://elasticsearch:9200` и
  `ELASTICSEARCH_ENABLED=true`; пустой `ELASTICSEARCH_URL` или `ELASTICSEARCH_ENABLED=false`
  отключает отправку логов, не ломая приложение. В dev без ключей провайдеров работают
  mock-адаптеры: `MAIL_TRANSPORT=log`, `SMS_PROVIDER=mock`, `PAYMENT_PROVIDER=mock`,
  `S3_*` пустые → локальный `REPORT_STORAGE_DIR`, OAuth-провайдеры `enabled=false`.
  `DB_SYNCHRONIZE=false` по умолчанию; для существующей БД новые колонки
  (`report_jobs.recipients`, `email_deliveries.dedupe_key`, `webhook_deliveries.generation`)
  добавляются миграцией или разово `DB_SYNCHRONIZE=true` в dev.
- Production (`NODE_ENV=production`) валидация env требует `PAYMENT_PROVIDER=yookassa` + ключи,
  `SMS_PROVIDER=smsru` + `SMSRU_API_ID` и `SMS_TEST_MODE=false`, `MAIL_TRANSPORT=smtp`,
  сильные отдельные секреты (`JWT_SECRET`, `INTERNAL_API_KEY`, `OTP_HMAC_SECRET`,
  `MFA_ENCRYPTION_KEY`, `EMAIL_UNSUBSCRIBE_SECRET`, `PAYMENT_WEBHOOK_SECRET`,
  `WEBHOOK_ENC_KEY`, `WEBHOOK_INCOMING_SECRET`), запрещает `DB_SYNCHRONIZE=true`,
  `WEBHOOK_ALLOW_HTTP=true`, `WEBHOOK_ALLOW_PRIVATE_HOSTS=true`, `CORS_ORIGIN=*`.
  `PUBLIC_API_URL` используется в ссылках отписки; `EMAIL_MAX_RECIPIENTS`/`SMS_MAX_RECIPIENTS`
  и `*_RATE_LIMIT_PER_HOUR` ограничивают кампании/тестовые/транзакционные отправки.
- Kafka UI: `http://localhost:8080` (cluster `local`, bootstrap `kafka:29092` внутри
  Compose), топики `employee.*.v1`, `task.*.v1`, `*.retry.1..3`, `*.dlq`, сообщения и
  consumer groups. Для сервисов, запущенных на хосте, в `backend/.env` должно быть
  `KAFKA_ENABLED=true` и `KAFKA_BROKERS=localhost:9092`, иначе Kafka-продюсер/консьюмер
  отключены и outbox не публикуется.
- Kibana: Data View `nestjs-logs`, time field `timestamp` или `@timestamp`; запросы
  `event: employee.created`, `level: error`, `event: http.error`.

## Роли и ограничения

- `admin`: users CRUD, audit-logs, удаление departments/employees/tasks, webhooks endpoints/deliveries/events
  (полное управление), просмотр всех платежей и отчётов, все типы отчётов (`payments`, `audit`,
  `employees`, `users` internal), employees GET/POST/PATCH/image.
- `admin`, `manager`: products CRUD (v1/v2), orders status, departments/employees/tasks create/update,
  загрузка изображения сотрудника, email/sms templates/campaigns/suppressions/opt-outs, возвраты платежей,
  employees GET/POST/PATCH/image, отчёты (manager — только `orders|products|tasks`).
- `user`: свои заказы, платежи, уведомления, профиль, OAuth-привязки, MFA; products list/get — публично;
  reports и employees недоступны (403/AccessDenied), departments/tasks GET — доступны.
- `admin`, `manager`, `user`: chat history, отправка сообщений и Socket.IO `/chat` (только активные пользователи);
  notifications/email unsubscribe/incoming webhooks/OTP/OAuth/платежи — по правилам выше.
- Нельзя деактивировать себя и оставить систему без активного админа; нельзя отвязать последний способ входа.
- Статусы заказов: `pending → paid → shipped → delivered`; `pending|paid → cancelled`.
- Статусы платежей: `pending → waiting_for_capture → succeeded`, `canceled`, возвраты
  (полный/частичный); успешная оплата переводит заказ в `paid`; отмена заказа отменяет
  pending-платежи и возвращает списанные.
- Статусы доставок email/SMS включают `cancelled`; статусы webhook delivery — `pending|success|failed`
  (с `generation`, инкрементируемым при retry).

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
- Уведомления/SSE:
  - `GET /api/v1/notifications?page&limit&unreadOnly&type` → `{ data, meta }`;
    `GET /unread-count` → `{ data: { count } }`; `GET/PATCH /preferences` — массив
    `{ type, channel, enabled }`; `PATCH /:id/read` → `{ data: Notification | null }`;
    `POST /read-all` → `{ data: { updated } }`; `DELETE /:id` → `{ data: { success: true } }`.
  - SSE `GET /api/v1/notifications/stream` (Bearer, через fetch + ReadableStream на фронте):
    `event: notification` с `{ id, type, title, body, data, createdAt, unreadCount }`,
    `event: read` с `{ id, readAt }`, `event: heartbeat` с `{ timestamp }`. События
    рассылаются между инстансами через Redis pub/sub (`notifications:stream`, поле `origin`).
    mark-read/read-all/delete эмитят `read`-события. На фронте
    `shared/api/notifications-stream.ts` парсит чанки/CRLF, при 401 обновляет токен
    и переподключается с backoff (повторный 401 без нового токена очищает сессию);
    badge в `features/notification-bell` и страница `/notifications`.
- Email/SMS:
  - Шаблоны: `{ code, name?, subject?, body/html?, variables? }` (email supports MJML/Handlebars);
    кампании: `{ name, templateCode, audienceFilter?: { roles?, emails?, phones?, activeOnly? }, scheduledAt? }`.
  - `POST /campaigns/:id/send` идемпотентен, атомарно захватывает кампанию (`draft|scheduled → sending`)
    и ставит доставки в BullMQ (jobId без `:`, например `email-<campaignId>-<hash>`); `:id/test` шлёт
    тест на `{ email }` / `{ phone }` (rate limit, проверка suppression/opt-out и активного шаблона);
    `:id/cancel` отменяет запланированные/queued доставки (статус `cancelled`); `:id/deliveries|messages`
    отдают журнал `{ data, meta }`. Suppression/opt-out списки — CRUD с `GET/POST/DELETE`.
    Для production: `MAIL_TRANSPORT=smtp`, `SMS_PROVIDER=smsru` + `SMSRU_API_ID`, `SMS_TEST_MODE=false`.
- Платежи:
  - `POST /api/v1/payments { orderId }` (можно `Idempotency-Key`) → `Payment` (mock: `pending`
    - `confirmationUrl`; `POST /:id/mock/confirm` подтверждает); `GET /payments` → `{ data, meta }`;
      `GET /:id`; `POST /:id/refund` (admin/manager) → `PaymentRefund`.
  - Суммы — в minor units (`amountMinor`, `currency`); фронт форматирует `formatMinorMoney`.
  - Вебхуки: `mock` — HMAC `x-payment-webhook-signature` по raw body; `yookassa` — без подписи,
    состояние сверяется с API провайдера; поддержаны `refund.succeeded|canceled`.
- Отчёты:
  - `POST /jobs` → 202 `{ data: ReportJob }` (`status: queued|processing|completed|failed|canceled`,
    `progress`, `fileName`, `mimeType`, `sizeBytes`, `error?`); `GET /jobs` → `{ data, meta }`;
    `GET /jobs/:id/download` → файл (`Content-Disposition` с `filename*`) или 302 на presigned URL;
    `DELETE /jobs/:id` отменяет/удаляет задачу и файл. Manager создаёт/видит только
    `orders|products|tasks`; admin-only типы `payments|audit|employees`; `user` получает 403.
  - Расписания: `{ type, format, cron, params?, recipients?, enabled? }`; `cron` — UTC
    (5/6 полей, `cron-parser`), `GET/PATCH/DELETE /schedules`; лимит 20 расписаний на пользователя;
    `recipients` сохраняются в job и получают готовый файл по email.
- Webhooks:
  - Endpoint: `{ url, description?, events[], enabled, secret? }`; секрет возвращается только при
    создании/ротации (`rotate-secret`). События каталога: `order.created.v1`, `order.paid.v1`,
    `payment.succeeded.v1`, `payment.refunded.v1`, `notification.created.v1`,
    `employee.created|updated|deleted.v1`, `task.created|updated|deleted.v1`.
  - Доставки: `{ id, endpointId, eventType, eventId, status, attempts, lastResponseStatus?, generation?, ... }`;
    `POST /deliveries/:id/retry` повторяет (инкрементирует `generation`, возвращает `WebhookDelivery`);
    `GET /events` — каталог + последние события.
- OAuth/MFA UI:
  - `/login` показывает кнопки OAuth (по `oauthApi.providers()`), MFA challenge
    (`mfaRequired` → `mfaApi.verify`), OTP-вход (только email, SMS идёт на телефон из профиля);
    `?oauthError=` отображается ошибкой (`account_disabled` → сообщение о деактивации).
  - `/oauth-callback` обменивает `?code=&provider=` через `oauthApi.exchange` (поддерживает MFA
    challenge) и сохраняет сессию; `/profile` управляет MFA (`setup/enable/disable`; для
    `passwordSet=false` пароль не требуется) и привязками OAuth (`POST :provider/link` → редирект
    на `url`, `accounts/unlink`), показывает `?oauthLinked=`/`?oauthError=`.

## Структура

- `apps/api-gateway/` — публичный HTTP-вход: reverse proxy (`proxy/`), Socket.IO proxy
  (`socket/`), агрегированный `/health`, `/metrics`, `/`; Swagger проксируется в auth.
- `apps/auth-service/src/<domain>/` — auth, users, products, orders, chat, audit, otp (OTP/TOTP),
  oauth (Google/Yandex), payments (YooKassa/mock), internal-reports, health, database/seeds;
  `auth-service` хранит `auth_db` и остаётся владельцем Swagger-документации. Есть internal
  controllers `internal-reports` и `internal/users/audience`.
- `apps/employee-service/src/<domain>/` — departments, employees (HTTP + gRPC
  `EmployeeService`, internal report rows), health; БД `employee_db`; outbox-события сотрудников.
- `apps/task-service/src/<domain>/` — tasks (internal report rows), gRPC-клиент сотрудников (`grpc/`),
  health; БД `task_db`; outbox-события задач.
- `apps/notification-service/src/` — `notifications/` (Kafka consumer, BullMQ processor,
  идемпотентность/ретраи/DLQ, REST/SSE/preferences, internal notifications), `email/`
  (шаблоны/кампании/доставки/suppressions/unsubscribe/webhooks, MJML/Handlebars), `sms/`
  (SmsProvider SMS.ru/mock, шаблоны/кампании/сообщения/opt-outs/webhooks), `webhooks/`
  (исходящие endpoints/deliveries/events, входящие, SSRF/crypto/HTTP-клиент), `common/`
  (trusted request/roles), `health/`; БД `notification_db`.
- `apps/report-service/src/` — `reports/` (jobs/schedules CRUD, ReportDataClient, storage S3/local,
  PDF/XLSX/CSV генераторы, BullMQ processor, scheduler), `health/`; БД `report_db`.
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
  `task_test`, `notification_test`, `report_test`; gateway e2e проксирует на фейковый
  upstream (включая traversal/XFF/identity-тесты). Фичевые спеки: `auth-features`
  (OTP/MFA/OAuth/payments/internal reports), `notification-features`
  (notifications/SSE/email/SMS/webhooks), `report-features` (jobs PDF/XLSX/CSV, ownership,
  RBAC manager/admin, schedules).
- `docs/` — заметки по интеграциям (`redis-and-s3.md`, `monitoring-and-logging.md`).
- Подробные правила по папкам всего репозитория — в корневом `README.md`/`AGENTS.md`.

## Проверка

- Swagger: `http://localhost:3010/api/docs`, OpenAPI JSON: `http://localhost:3010/api/docs-json`.
- Сборка всех сервисов: `npm run build:all` (или `build:gateway|auth|employee|task|notification|report`),
  результат — `dist/apps/<service>/main.js`.
- Unit: `npm test` из `backend/`; e2e: `npm run test:e2e`; lint: `npm run lint`.
- В корне репозитория настроены husky-хуки: `pre-commit` запускает lint-staged (Prettier +
  oxlint для затронутых пакетов), `commit-msg` проверяет Conventional Commits через
  commitlint, `pre-push` — `npm test` (unit backend + frontend).
- Изменения API синхронизировать с `frontend/src/shared/types/api.ts`,
  `frontend/src/shared/api/endpoints.ts`, страницами и обоими `SKILL.md`.
