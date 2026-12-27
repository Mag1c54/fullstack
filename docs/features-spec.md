# ТЗ и выбор технологий: 8 продуктовых фич

Статус: **реализовано и проверено (backend + frontend + e2e)**.
Дата: 2026-12-24.

Выбранный стек: `@nestjs/mail` + SMTP/Mailpit и BullMQ; уведомления — SSE + BullMQ
(без Socket.IO); OTP — Redis + HMAC + `otplib` + доставка через
`notification-service`; SMS — адаптер SMS.ru + mock dev; OAuth — `openid-client`
(Google) + Yandex OAuth2 adapter; платежи — модуль YooKassa в `auth-service`;
отчёты — отдельный `report-service` (`pdfmake` + `exceljs` + S3); webhooks — своя
реализация с HMAC/SSRF-защитой в `notification-service`.

Документ фиксирует рамки, предлагаемые наборы технологий, архитектуру, контракты,
безопасность и проверки для восьми фич:

1. Email-рассылка
2. Уведомления
3. OTP
4. СМС-рассылка
5. OAuth 2.0 (Google, Yandex)
6. Платежи
7. PDF / Excel / отчёты
8. Webhooks

Для каждой фичи предложены варианты A/B/C; рекомендуемый вариант помечен
`(Recommended)`. После выбора вариантов создаются проектные skills по каждой фиче
и выполняется реализация фазами.

---

## 1. Базовая архитектура и правила

Текущий стек, на который опираются все фичи:

- NestJS 12 (ESM, TypeScript), монорепозиторий `backend/apps/*` и `backend/libs/*`.
- PostgreSQL 16 + TypeORM: отдельные БД `auth_db`, `employee_db`, `task_db`.
- Redis 7, Kafka + Transactional Outbox (`employee.*.v1`, `task.*.v1`),
  BullMQ, S3-совместимое хранилище, Socket.IO (`/chat`), Prometheus/Grafana,
  структурированные логи в Elasticsearch/Kibana.
- Публичный вход — `api-gateway` `:3010`: проверяет JWT, вырезает поддельные
  `x-user-*`/`x-internal-token`, проксирует HTTP и Socket.IO, отдаёт `/health`,
  `/metrics`, Swagger.
- Frontend: React 19 + Vite + TypeScript, Ant Design 6, TanStack Query, Zustand,
  FSD-слои, Vitest + Testing Library.

Общие правила для всех фич:

- Один домен = один NestJS-модуль в сервисе-владельце; в чужую БД напрямую не ходим,
  только внутренние HTTP/gRPC/Kafka-вызовы с `x-internal-token`.
- Секреты и настройки — только в `backend/.env` (+ `.env.example`, Compose,
  `configuration.ts`, `env.validation.ts`). В коде и логах секретов нет.
- DTO-валидация, единый формат ошибок, аудит важных мутаций, идемпотентность
  внешних вызовов, ретраи через BullMQ/outbox, DLQ и метрики.
- Ответы списков: `{ data, meta }`, элемент/мутация: `{ data }` — если у домена нет
  причин отступить (у `departments/employees/tasks` сейчас сырые сущности).
- После изменения API синхронизируются `frontend/src/shared/types/api.ts`,
  `frontend/src/shared/api/endpoints.ts`, страницы, `backend/SKILL.md`,
  `frontend/SKILL.md` и README.
- Проверки после каждой фазы: `npm --prefix backend run lint`, `npm --prefix backend test`,
  `npm --prefix backend run build:all`; при изменении API/БД — `test:e2e`;
  frontend — `lint`, `test`, `build`.

Кандидаты first-party пакетов NestJS (API сверить с актуальной документацией перед
установкой): `@nestjs/mail`, `@nestjs/webhooks`, `@nestjs/idempotency`,
`@nestjs/resilience`, `@nestjs/outbox`, `@nestjs/bullmq`, `@nestjs/schedule`,
`@nestjs/throttler`, `@nestjs/swagger`, `@nestjs/terminus`. Уже установленные
`@nestjs/axios`, `@nestjs/jwt`, `@nestjs/typeorm`, `@nestjs/websockets` остаются
основой.

### Общие изменения инфраструктуры (нужны почти для всех вариантов)

- `notification-service` становится stateful: новая БД `notification_db`
  (`docker/postgres/init/01-create-databases.sql`, Compose, `.env`), TypeORM,
  health-check с БД.
- `api-gateway`: расширить таблицу маршрутов (`/api/v1/email`, `/api/v1/sms`,
  `/api/v1/webhooks`, `/api/v1/payments`, `/api/v1/reports`, `/api/v1/auth/oauth`
  и т.д.), при необходимости — несколько Socket.IO namespace (сейчас proxy жёстко
  направлен в `auth-service` только для `/socket.io`).
- `libs/contracts`: новые версионированные события (`order.paid.v1`,
  `payment.succeeded.v1`, `payment.refunded.v1`, `notification.created.v1` и т.п.),
  обновление `docker/kafka/create-topics.sh`.
- Локальная разработка: Mailpit (`smtp :1025`, UI `:8025`) для писем, mock-адаптеры
  SMS/платежей, S3/MinIO (если ещё не поднят локально).
- Для новых таблиц в production — TypeORM-миграции; `synchronize=true` остаётся
  только для dev/test.

---

## 2. Матрица решений

| #   | Фича                 | Выбранный стек                                                                                                                                                   | Статус     |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1   | Email-рассылка       | `@nestjs/mail`/SMTP (`Mailpit` dev, `LogMailTransport` fallback) + Handlebars/MJML-совместимые шаблоны + BullMQ + БД `notification_db`                           | реализовано |
| 2   | Уведомления          | `notification_db` + REST `/api/v1/notifications` + **SSE `/api/v1/notifications/stream`** + BullMQ; Socket.IO не используется                                     | реализовано |
| 3   | OTP                  | Свой модуль в `auth-service` (Redis, HMAC-хеш кода, TTL/попытки/лимиты) + доставка через `notification-service` + `otplib` для TOTP                             | реализовано |
| 4   | СМС-рассылка         | Адаптер `SmsProvider` в `notification-service` + BullMQ/rate limit + БД; SMS.ru primary + mock dev                                                              | реализовано |
| 5   | OAuth 2.0            | `openid-client` для Google OIDC + Yandex OAuth2 adapter, PKCE/state/nonce, one-time code exchange, `oauth_accounts` в `auth_db`                                 | реализовано |
| 6   | Платежи              | Модуль `payments` в `auth-service` рядом с `orders`; универсальный адаптер + YooKassa REST (mock в dev), webhooks, refunds, идемпотентность                      | реализовано |
| 7   | PDF / Excel / отчёты | Новый `report-service` (`report_db`, `:3006`) + `pdfmake` + `exceljs` + BullMQ + S3 presigned URL (local fallback)                                             | реализовано |
| 8   | Webhooks             | Свои исходящие/входящие в `notification-service`: HMAC-подпись, BullMQ retries/DLQ, журнал доставок, SSRF-guard; входящие — raw-body + проверка подписи         | реализовано |

---

## 3. Фича 1. Email-рассылка

### Цель и рамки

- Транзакционные письма: OTP/сброс пароля (сейчас `forgot-password` только
  возвращает `devCode`), статусы заказа/платежа, уведомления, отчёты.
- Маркетинговые рассылки: шаблоны, аудитории/сегменты, тестовая отправка,
  планирование, отмена, массовая отправка батчами, ссылка отписки, suppression-list
  (отписки, hard bounce, жалобы), журнал доставок и базовая статистика.
- Согласие на маркетинг: без явного opt-in рассылать нельзя; в письме обязательны
  `List-Unsubscribe` и видимая ссылка отписки (152-ФЗ/антиспам).

### Варианты технологий

**A. `@nestjs/mail`/Nodemailer + MJML/Handlebars + SMTP + BullMQ (Recommended)**

- Транспорт: SMTP через `nodemailer`/first-party `@nestjs/mail`; провайдер задаётся
  конфигом (Postmark, SendGrid, Unisender, Amazon SES, Mailpit локально).
- Шаблоны: MJML → HTML + Handlebars (или аналог) с версионированием; рендер в
  отдельном шаблоне, без пользовательского HTML.
- Очередь: BullMQ `email` с детерминированным `jobId`, батчинг, rate limit,
  ретраи с backoff, DLQ; статусы доставки через webhook провайдера.
- Плюсы: контроль, локальный Mailpit без внешних ключей, один адаптер под любого
  SMTP-провайдера, переиспользует Redis/BullMQ.
- Минусы: сами отвечаем за прогрев домена/доставляемость и обработку bounce.

**B. Провайдерский SDK (Resend/SendGrid) + React Email**

- SDK провайдера, шаблоны компонентами React Email, аналитика и доставляемость
  на стороне провайдера.
- Плюсы: быстрый старт, хорошая аналитика и доставляемость.
- Минусы: vendor lock-in, ключи и данные у провайдера, часть функций платная.

**C. Listmonk (self-hosted) для маркетинга + Nodemailer для транзакционных**

- Маркетинговые кампании/подписчики/аналитика в Listmonk по API; транзакционные
  письма — из приложения.
- Плюсы: готовая маркетинговая система, меньше собственного кода.
- Минусы: ещё один сервис и БД в Compose, два источника шаблонов/статусов,
  интеграция прав и аудитории.

### Архитектура (для A)

- Модуль `email` в `notification-service` (там уже Kafka/BullMQ/Redis); БД
  `notification_db`. Транзакционные письма принимаются через внутренний API
  `POST /internal/email/send` (с `x-internal-token`) или событие Kafka.
- Аудитория: пользователи из `auth-service` через внутренний endpoint
  (`/internal/users/audience` по фильтрам роль/активность/подписка) + импортированные
  контакты в `notification_db`; снапшот email на момент отправки.
- Шаблоны: `email_templates` (`id`, `code`, `subject`, `mjml`, `html`, `version`,
  `isActive`), кампании: `email_campaigns` (`id`, `name`, `templateCode`, `status`
  `draft|scheduled|sending|sent|cancelled`, `scheduledAt`, `audienceFilter`,
  `createdBy`, `stats`), доставки: `email_deliveries` (`id`, `campaignId`,
  `recipientEmail`, `userId?`, `providerMessageId`, `status`
  `queued|sent|delivered|bounced|complained|failed`, `error`, timestamps),
  подавления: `email_suppressions` (`email`, `reason`
  `unsubscribed|hard_bounce|complaint`, `source`, `createdAt`).
- Публичная отписка: одноразовый подписанный токен (HMAC, срок действия) в ссылке
  `/unsubscribe?token=...`; не раскрывает email в URL; повторная отписка идемпотентна.
- Webhook провайдера (bounce/complaint/delivered) — входящий webhook с проверкой
  подписи, идемпотентностью по `providerEventId` и асинхронной обработкой.

### API (gateway → `notification-service`)

- `GET/POST/PATCH/DELETE /api/v1/email/templates` (admin/manager).
- `GET/POST/PATCH/DELETE /api/v1/email/campaigns`, `POST /api/v1/email/campaigns/:id/test`,
  `POST /api/v1/email/campaigns/:id/send`, `POST /api/v1/email/campaigns/:id/cancel`
  (admin/manager).
- `GET /api/v1/email/campaigns/:id/deliveries` (пагинация/фильтры).
- `GET/POST/DELETE /api/v1/email/suppressions`.
- `POST /api/v1/email/webhooks/:provider` (public, raw body).
- `GET /api/v1/email/unsubscribe?token=...` (public, HTML/JSON) и
  `POST /api/v1/email/unsubscribe` (public).
- Внутренний `POST /internal/email/send` для OTP/платежей/уведомлений.

### Безопасность и надёжность

- Доменные ключи DKIM/SPF/DMARC — требование эксплуатации, не кода.
- Rate limit на отправку и на публичные endpoint'ы; капча/лимит на повторную отписку
  не нужна, но токен подписан и имеет срок.
- Никаких секретов/персональных данных в логах; email маскируется при необходимости.
- Ретраи только для временных ошибок провайдера; hard bounce → suppression.
- Идемпотентность: `jobId = email:<campaignId>:<recipientHash>`; повторный запуск
  кампании не дублирует письма.

### Frontend и тесты

- Страница `Email` (FSD `pages/email-campaigns` + `features/email-campaign-form`):
  шаблоны, кампании, статус, тестовая отправка, журнал доставок, suppression-list.
- Unit: рендер шаблона, подпись/проверка unsubscribe-токена, маппинг статусов
  провайдера, идемпотентность jobId. E2E: кампания с mock-провайдером, отписка,
  webhook bounce → suppression, повторная отправка не дублирует.
- Env: `MAIL_TRANSPORT`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`,
  `MAIL_FROM`, `MAIL_REPLY_TO`, `PUBLIC_APP_URL`, `EMAIL_RATE_LIMIT_PER_SEC`,
  `EMAIL_BATCH_SIZE`, ключи выбранного провайдера.

---

## 4. Фича 2. Уведомления

### Цель и рамки

- In-app центр уведомлений: список с пагинацией/фильтром непрочитанных, счётчик
  непрочитанных, отметить прочитанным/все прочитанными, удаление.
- Настройки каналов и типов событий на пользователя (in-app/email/sms/push-off),
  Digest/тихие часы — опционально после MVP.
- Real-time доставка в открытую вкладку, сохранение уведомления при офлайне.
- Единый fan-out: событие Kafka → in-app запись → каналы (email/SMS/webhooks) через
  BullMQ с ретраями/DLQ.
- Существующий `notification-service` сейчас только логирует доставку; нужно
  заменить симуляцию реальным хранением и доставкой, сохранив идемпотентность
  `notification:event:<eventId>` и retry/DLQ.

### Варианты технологий

**Выбрано: `notification-service` + `notification_db` + REST + SSE + BullMQ**

- PostgreSQL/TypeORM в `notification-service`; таблицы `notifications`,
  `notification_preferences`, `notification_deliveries` (по каналам).
- REST `/api/v1/notifications`: список `{ data, meta }`, `GET /unread-count`,
  `PATCH /:id/read`, `POST /read-all`, `DELETE /:id`, `GET/PATCH /preferences`.
- Real-time: `GET /api/v1/notifications/stream` (SSE, `text/event-stream`) —
  однонаправленный поток событий `notification` (`{ id, type, title, body, data,
  createdAt, unreadCount }`) для текущего пользователя. Команды (read/delete)
  идут через REST. Поток закрывается по таймауту/отключению клиента и шлёт
  heartbeat-комментарий каждые 15 секунд; gateway проксирует его как поток без
  буферизации и с отключённым таймаутом.
- BullMQ (`notifications`): Kafka-событие → идемпотентная запись в
  `notifications` → SSE-push; email/SMS-каналы — отдельные очереди с ретраями.
- Почему не Socket.IO: SSE проще (обычный HTTP, не требует отдельного
  WebSocket-прокси и Redis adapter), браузер сам переподключается; обратные
  действия пользователя и так REST. BullMQ не является оверкиллом: он даёт
  ретраи, backoff, DLQ и fan-out, которые нельзя надёжно сделать на одном SSE.
- Плюсы: единый владелец домена, совпадает с существующим маршрутом
  `/api/v1/notifications`, переиспользует Kafka/BullMQ/Redis.
- Минусы: однонаправленный канал; для нескольких инстансов нужен Redis pub/sub
  или sticky-session (в MVP SSE-соединения обслуживаются инстансом, создавшим
  уведомление; fan-out через Redis pub/sub предусмотрен).

**C. In-app в `auth-service`**

- Хранение и Socket.IO в `auth-service` (там уже `/chat` и пользователи),
  `notification-service` остаётся воркером доставки и вызывает внутренний API
  `auth-service`.
- Плюсы: нет нового DB-подключения и socket-proxy, проще доступ к пользователям.
- Минусы: размывает границы доменов, `auth-service` растёт,fan-out и хранение
  разделены между сервисами.

**D. Managed (Novu / Firebase Cloud Messaging)**

- Готовый центр уведомлений/провайдер; интеграция через API/SDK.
- Плюсы: быстрый старт, push-каналы из коробки.
- Минусы: внешняя зависимость, стоимость, данные вне контура, ограниченная
  кастомизация под текущие события.

### Модель данных и контракты (для A/B)

- `notifications`: `id`, `userId`, `type` (например `order.paid`,
  `task.assigned`, `employee.created`), `title`, `body`, `data jsonb`, `readAt`,
  `createdAt`, `dedupeKey` (unique, например eventId+userId), индексы
  `(userId, readAt, createdAt)`.
- `notification_preferences`: `userId` + `type` + `channel` + `enabled` (или
  `settings jsonb` с дефолтами).
- `notification_deliveries`: `id`, `notificationId`, `channel`, `status`
  `pending|sent|failed|skipped`, `providerMessageId`, `error`, `attempts`.
- События Kafka расширяются полем получателя (`userId`) или резолвятся через
  identity-сервис; для существующих `employee.*`/`task.*` определяем правило
  получателя (например, назначенный сотрудник/администраторы) и фиксируем в
  контракте события.
- При создании уведомления в той же транзакции — запись в outbox (если есть БД)
  или публикация `notification.created.v1` для webhooks/audit.

### Gateway и Socket.IO

- `/api/v1/notifications/*` уже маршрутизируется в `notification-service`.
- `/api/v1/notifications/stream` проксируется gateway как SSE-поток: gateway
  проверяет JWT и передаёт доверенные `x-user-id`/`x-internal-token`, не буферизует
  ответ и не применяет короткий таймаут. `EventSource` не умеет Authorization-
  заголовок, поэтому frontend читает поток через `fetch` + `ReadableStream` с
  Bearer-токеном (и переподключается с backoff).
- Direct-доступ к `notification-service` закрыт сетью Compose (`expose`, не
  `ports`); сервис всё равно проверяет наличие доверенного `x-user-id` для
  пользовательских маршрутов и `x-internal-token` для внутренних.

### Frontend и тесты

- Колокольчик в `app-layout` с badge непрочитанных + страница `Notifications`
  (список, фильтр, read/read-all, настройки каналов). SSE-клиент — через
  `fetch` + `ReadableStream` с Bearer-токеном, reconnect с backoff.
- Unit: дедупликация, preferences/каналы, маппинг событий, парсер SSE; e2e:
  событие Kafka → запись → REST → read; SSE получает уведомление только своего
  пользователя; повторное событие не дублируется; DLQ/retry сохраняются.

---

## 5. Фича 3. OTP

### Цель и рамки

- Единый сервис одноразовых кодов для сценариев: подтверждение email, подтверждение
  телефона, вход по OTP (passwordless), 2FA (TOTP) при входе, сброс пароля.
- Сейчас в `auth-service` уже есть генерация кода для `forgot-password`: Redis,
  TTL 10 минут, 5 попыток, rate limit по IP, `devCode` в development/test. Новый
  модуль должен переиспользовать/обобщить эту логику, не ломая существующий API.

### Варианты технологий

**A. Свой OTP-модуль в `auth-service` + Redis + доставка через `notification-service` + `otplib` (Recommended)**

- Генерация: `crypto.randomInt` (6 цифр), хранение только HMAC-SHA-256(код + pepper)
  с солью/контекстом (не открытый код), TTL 5–10 минут, один активный код на
  назначение, атомарная замена, счётчик попыток (5) и одноразовое погашение.
- Ключи Redis: `otp:<purpose>:<subjectHash>` (код), `otp:attempts:...`,
  `otp:rate:ip:<ip>`, `otp:rate:subject:<hash>`, `otp:send-cooldown:...`.
  Лимиты: per IP, per identifier, cooldown 30–60 сек, дневной кап.
- Доставка: email/SMS через `notification-service` (внутренний API или Kafka),
  не из `auth-service` напрямую. В development/test возвращается `devCode` (или
  Mailpit), в production — только реальная доставка.
- TOTP 2FA: `otplib` (генерация секрета, `otpauth://` URI, QR через `qrcode`);
  секрет TOTP хранится зашифрованным/в защищённом виде, backup-коды — хешированные
  и одноразовые; после пароля выдаётся короткоживущий pre-auth challenge JWT,
  который меняется на access/refresh только после успешного OTP/TOTP.
- Плюсы: полный контроль, переиспользует Redis/JWT/audit, дешёво, легко тестировать
  с fake clock.
- Минусы: ответственность за безопасность и rate limiting на нас.

**B. Только email/phone OTP (без TOTP/2FA)**

- Тот же модуль, но без `otplib`/QR/backup-кодов; меньше объём.
- Подходит, если 2FA пока не нужна; TOTP можно добавить позже.

**C. Managed Verify (Twilio Verify / Firebase Auth Phone)**

- Провайдер сам генерирует, отправляет и проверяет код; приложение хранит только
  результат/сессию.
- Плюсы: меньше кода и забот о доставке; готовые антифрод-механизмы.
- Минусы: оплата за проверку, зависимость от провайдера, данные уходят наружу,
  интеграция с существующим JWT/audit всё равно нужна.

### Модель данных, API, безопасность

- Для TOTP в `auth_db` (`users` или отдельная `user_mfa`): `totpSecretEncrypted`,
  `totpEnabled`, `backupCodesHash[]`/таблица, `enabledAt`; для одноразовых кодов
  хватает Redis (переживать рестарт не обязан, TTL короткий). Для аудита —
  события `auth.otp.requested|verified|failed|locked`, `auth.mfa.enabled|disabled`.
- API (в `auth-service`, публично через `/api/v1/auth/...`):
  - `POST /api/v1/auth/otp/request` `{ purpose: 'email_verify'|'phone_verify'|'login'|'reset_password', email?/phone? }`
    → `{ message }` (в dev/test `devCode?`); всегда одинаковый ответ для
    существующего/несуществующего пользователя, чтобы не раскрывать аккаунты.
  - `POST /api/v1/auth/otp/verify` `{ purpose, email?/phone?, code }` →
    `{ data: { verified: true, ... } }` или для `login` — `AuthResponse`.
  - `POST /api/v1/auth/mfa/totp/setup` (JWT) → `{ secret, otpauthUrl, qrDataUrl }`;
    `POST /api/v1/auth/mfa/totp/enable` `{ code }` → backup-коды (один раз);
    `POST /api/v1/auth/mfa/totp/disable` `{ code }`; `POST /api/v1/auth/mfa/verify` —
    обмен pre-auth challenge на токены.
  - `POST /api/v1/auth/login` при включённом 2FA возвращает
    `{ mfaRequired: true, challengeToken }` вместо токенов (изменение контракта
    синхронизировать с фронтом).
- Безопасность: сравнение кода `timingSafeStringEqual`; защита от перебора (5
  попыток → инвалидация кода + audit); rate limit по IP/идентификатору/каналу;
  нельзя повторно использовать код; коды не логируются; `devCode` только не в
  production; смена пароля/отключение 2FA требуют подтверждения; challenge JWT
  короткоживущий (5 минут) и одноразовый (jti в Redis).
- Env: `OTP_TTL_SECONDS=600`, `OTP_LENGTH=6`, `OTP_MAX_ATTEMPTS=5`,
  `OTP_RESEND_COOLDOWN_SECONDS=60`, `OTP_RATE_LIMIT_*`, `OTP_HMAC_SECRET`,
  `MFA_CHALLENGE_TTL_SECONDS=300`, `MFA_TOTP_ISSUER`.

### Frontend и тесты

- Формы: запрос/ввод кода при подтверждении email/телефона, вход по OTP,
  экран 2FA после логина, настройка TOTP в `profile` (QR + backup-коды).
- Unit с fake clock: истечение, лимит попыток, одноразовость, cooldown, timing-safe
  сравнение; e2e: request → verify, неверный код 5 раз → блокировка, TOTP setup →
  enable → login с challenge, повторное использование challenge отклоняется,
  старый `forgot-password` продолжает работать.

---

## 6. Фича 4. СМС-рассылка

### Цель и рамки

- Транзакционные SMS (OTP, статусы заказа/платежа) и массовые рассылки
  (акции/уведомления) с шаблонами, аудиториями, расписанием, отпиской, контролем
  стоимости и статусами доставки.
- В РФ обязательно учитывать согласие абонента, STOP/отписку, регистрацию
  альфа-имени отправителя и требования операторов/152-ФЗ; для международных
  номеров — свои правила (Twilio и т.п.).

### Варианты технологий

**A. Адаптер `SmsProvider` + SMS.ru primary + mock в dev (Recommended для РФ)**

- Модуль `sms` в `notification-service` + `notification_db`; интерфейс
  `SmsProvider { send, getStatus, verifyWebhook? }`; адаптеры: `smsru` (HTTP API),
  `mock` (лог/файл в dev/test), при необходимости `twilio`/`smsc`.
- Очередь BullMQ `sms` с rate limit (провайдер/номер/кампания), ретраи с backoff,
  DLQ; для массовых рассылок — батчи и расписание (`@nestjs/schedule` + Redis-lock,
  чтобы cron не дублировался на инстансах).
- Валидация и нормализация номеров: `libphonenumber-js` (E.164); черный список
  стран/премиум-номеров, дедупликация получателей.
- Доставка статусов: webhook/опрос провайдера (`delivered`, `rejected`, `expired`),
  идемпотентность по `providerMessageId`.
- Плюсы: локальный mock, смена провайдера без переписывания домена, контроль
  лимитов/стоимости, аудит.
- Минусы: нужно реализовать адаптер и обработку статусов.

**B. Другой российский провайдер (SMSC.ru / SendPulse / Т-Банк SMS / MTS Exolve)**

- Тот же адаптер, другой primary-провайдер; выбирается по цене/региону/API.
- Отличия только в `SmsProvider`-адаптере и env.

**C. Twilio SDK (международный)**

- Официальный `twilio` SDK, Programmable SMS, статусы через webhook.
- Плюсы: простая интеграция, документация, международное покрытие.
- Минусы: дорого/сложно для РФ, требуется бизнес-верификация, данные за рубежом.

**D. Только внешняя платформа (SendPulse/Unisender/SMS Traffic) через API**

- Рассылки и аудитории живут на стороне платформы, приложение вызывает API.
- Плюсы: минимум кода, готовая аналитика.
- Минусы: зависимость, абонентская плата, меньше контроля и единого аудита.

### Модель данных, API, безопасность (для A/B/C)

- `sms_templates` (`code`, `text`, `variables`, `isActive`), `sms_campaigns`
  (`name`, `templateCode`, `status`, `scheduledAt`, `audienceFilter`, `createdBy`),
  `sms_messages`/`sms_deliveries` (`campaignId?`, `phone`, `userId?`, `provider`,
  `providerMessageId`, `status`, `segments`, `cost?`, `error`, timestamps),
  `sms_opt_outs` (`phone`, `source`, `createdAt`), `sms_suppressions` (невалидные/
  отписанные).
- Текст шаблона с переменными; валидация длины/сегментов; персонализация без
  подстановки непроверенных данных; в маркетинговых SMS — инструкция отписки
  (например, «Ответьте STOP» или ссылка), STOP-номера обрабатываются провайдером
  и/или входящим webhook.
- API (gateway → `notification-service`):
  - `GET/POST/PATCH/DELETE /api/v1/sms/templates`, `/api/v1/sms/campaigns`,
    `POST .../:id/test|send|cancel`, `GET .../:id/deliveries`,
    `GET/POST/DELETE /api/v1/sms/opt-outs`, `POST /api/v1/sms/webhooks/:provider`.
  - Внутренний `POST /internal/sms/send` для OTP/платежей.
- Env: `SMS_PROVIDER=smsru|smsc|twilio|mock`, `SMSRU_API_ID`, `SMSRU_FROM`,
  `SMS_SENDER_NAME`, `SMS_RATE_LIMIT_PER_SEC`, `SMS_DAILY_LIMIT`, `SMS_TEST_MODE`,
  `PUBLIC_APP_URL`; секреты только в `.env`.

### Frontend и тесты

- Страница `SMS` (шаблоны, кампании, тест, журнал, opt-out, статистика).
- Unit: нормализация номера, сегментация, шаблоны, маппинг статусов, rate limit,
  идемпотентность; e2e с mock-провайдером: кампания → сообщения → статусы,
  STOP-отписка исключает номер из следующих рассылок, повторный запуск не дублирует,
  OTP SMS уходит через тот же адаптер.

---

## 7. Фича 5. OAuth 2.0 (Google, Yandex)

### Цель и рамки

- Вход/регистрация через Google и Yandex, привязка OAuth-аккаунта к существующему
  пользователю, отвязка (если остаётся другой способ входа), запрет входа в
  деактивированный аккаунт.
- Пользователь без пароля (только OAuth) не должен получать доступ к
  password-reset/смене пароля без отдельной настройки.

### Варианты технологий

**A. `openid-client` + собственный Yandex OAuth2 adapter (Recommended)**

- Google: OpenID Connect через `openid-client` (discovery, authorization code +
  PKCE S256, проверка `state`, `nonce`, подписи/claims ID token, `email_verified`).
- Yandex: OAuth 2.0 authorization code flow (`https://oauth.yandex.ru/authorize`,
  `/token`, userinfo `https://login.yandex.ru/info?format=json`) через аккуратный
  адаптер на `fetch`/HTTP-клиент; проверка `state`, обмен кода только на сервере,
  нормализация профиля (`providerAccountId`, email, name, avatar).
- Поток для SPA: `GET /api/v1/auth/oauth/:provider/start` → redirect на провайдера
  (state/nonce/PKCE в httpOnly cookie или подписанном Redis-состоянии);
  `GET /api/v1/auth/oauth/:provider/callback` → проверка, поиск/создание/привязка
  пользователя → одноразовый код (Redis TTL ~60 сек) → redirect на frontend
  `/oauth/callback?code=...`; `POST /api/v1/auth/oauth/:provider/exchange` `{ code }`
  → существующий `AuthResponse`. Токены OAuth никогда не попадают в URL/логи.
- Таблица `oauth_accounts` в `auth_db`: `id`, `userId`, `provider`
  (`google|yandex`), `providerAccountId`, `email`, `emailVerified`, `avatarUrl`,
  `createdAt`, unique `(provider, providerAccountId)`, unique `(userId, provider)`.
- Связывание: если `email_verified` и email совпадает с существующим активным
  пользователем — привязываем (с аудитом) или требуем подтверждение по email
  (строгий вариант); иначе создаём пользователя с случайным `passwordHash@@`
  (вход по паролю невозможен) и ролью `user`. Email без `email_verified` не
  используем для автоматического связывания.
- Плюсы: современный OIDC, PKCE, контроль, без Passport-магии, вписывается в
  текущие JWT/refresh/audit.
- Минусы: Yandex-адаптер пишем и тестируем сами (моки провайдера).

**B. Passport strategies**

- `@nestjs/passport`, `passport-google-oauth20`, `passport-yandex` (или
  `passport-oauth2` с кастомной стратегией).
- Плюсы: привычно, много примеров; guards интегрируются в Nest.
- Минусы: больше boilerplate/сессий, поддержка Yandex-стратегии зависит от
  стороннего пакета, PKCE/state/one-time code всё равно настраивать вручную.

**C. Внешний IdP-брокер (Keycloak/Auth0/Supabase)**

- OAuth через внешний провайдер, приложение доверяет его токенам.
- Плюсы: соцвходы/2FA/админка из коробки.
- Минусы: меняет контур аутентификации (нужно связать с текущими JWT/ролями),
  дополнительная инфраструктура/стоимость.

### Безопасность

- Обязательные `state` (одноразовый, привязан к сессии/браузеру), PKCE S256 (Google
  и Yandex, если поддерживается), `nonce` для OIDC; TTL состояния 10 минут.
- Redirect URI строго из allowlist env (`OAUTH_GOOGLE_REDIRECT_URI`,
  `OAUTH_YANDEX_REDIRECT_URI`), никаких открытых редиректов.
- Проверка `email_verified` у Google; Yandex email считать доверенным только в
  рамках выданного провайдером профиля; не доверять email из query/body.
- Одноразовый code exchange, rate limit на start/callback/exchange, audit
  `auth.oauth.linked|login|failed`, защита от CSRF/фиксации сессии.
- Env: `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`,
  `OAUTH_GOOGLE_REDIRECT_URI`, `OAUTH_YANDEX_CLIENT_ID`,
  `OAUTH_YANDEX_CLIENT_SECRET`, `OAUTH_YANDEX_REDIRECT_URI`,
  `OAUTH_STATE_TTL_SECONDS`, `OAUTH_CODE_TTL_SECONDS`, `FRONTEND_URL`.

### API, frontend, тесты

- `GET /api/v1/auth/oauth/providers` (публичный список доступных),
  `GET /api/v1/auth/oauth/:provider/start`, `GET .../callback`,
  `POST .../exchange`, `GET /api/v1/auth/oauth/accounts` (JWT),
  `DELETE /api/v1/auth/oauth/accounts/:provider` (JWT; нельзя отвязать последний
  способ входа).
- Frontend: кнопки «Войти через Google/Yandex» на login/register, страница
  `/oauth/callback` (обмен кода, установка сессии, редирект), блок «Связанные
  аккаунты» в профиле.
- Тесты: mock OIDC/Yandex HTTP-сервер (state mismatch, повторный code, неверный
  nonce/подпись, email_verified=false, привязка/создание, деактивированный
  пользователь, отвязка последнего способа входа → 409).

---

## 8. Фича 6. Платежи

### Цель и рамки

- Оплата заказов (сейчас `orders` в `auth-service`: `pending → paid → shipped →
delivered`, `pending|paid → cancelled`, остатки списываются при создании).
- Создание платежа под заказ, перенаправление/виджет провайдера, обработка
  webhook, перевод заказа в `paid` атомарно с платежом, возвраты (полный/
  частичный), отмена, история платежей, чеки по 54-ФЗ (на стороне провайдера или
  фискализация), идемпотентность и сверка.
- Сервер **не принимает и не хранит данные карт** — только hosted checkout/redirect
  или виджет провайдера (PCI DSS SAQ A).

### Варианты технологий

**A. Модуль `payments` в `auth-service` + YooKassa REST adapter (Recommended для РФ)**

- `auth-service/src/payments`: контроллеры, сервис, сущности в `auth_db`, доступ к
  `orders` в той же БД → транзакционное обновление платежа и заказа без
  распределённых транзакций.
- Универсальный интерфейс `PaymentProvider { createPayment, getPayment,
cancelPayment, refund, verifyWebhook, mapStatus }`; YooKassa-адаптер через
  типизированный HTTP-клиент (`@nestjs/axios`/`fetch`), без тяжёлого SDK.
- YooKassa: test mode, redirect confirmation, методы (карты, СБП, кошелёк),
  webhooks, возвраты, чеки; проверка webhook через подпись/IP + перезапрос
  статуса платежа в API провайдера (не доверять только телу webhook).
- Плюсы: минимум новых сервисов, атомарность с заказом, покрывает РФ-способы
  оплаты, легко добавить второго провайдера через адаптер.
- Минусы: `auth-service` растёт; при желании выделить платежи в отдельный сервис
  это можно сделать позже (события/outbox).

**B. Отдельный `payment-service` + YooKassa**

- Новый сервис `apps/payment-service` (`:3006`, `payment_db`), общается с
  `auth-service` через внутренние HTTP/Kafka-события; заказ помечается `paid` по
  событию `payment.succeeded.v1`, outbox.
- Плюсы: чистый bounded context, независимое масштабирование/деплой.
- Минусы: распределённая согласованность, больше инфраструктуры и кода, сложнее
  транзакция «оплата + заказ» (нужна идемпотентность и сверка).

**C. Другие российские провайдеры (Т-Банк T-API / CloudPayments / Robokassa)**

- Тот же универсальный адаптер и модель, другой адаптер:
  - Т-Банк T-API: `TerminalKey` + подпись `Token` (SHA-256), Init/Confirm/Cancel/
    Refund, webhooks, СБП/карты, чеки;
  - CloudPayments: REST + виджет, webhooks с HMAC, карты/СБП;
  - Robokassa: XML/HTTP, подпись Password1/Password2, Result URL.
- Выбор зависит от договора/тарифов; архитектура не меняется.

**D. Stripe (международные платежи)**

- `stripe` SDK, Checkout Session + webhooks, Subscription/Refund API.
- Плюсы: отличный DX, тестовый режим, международные карты.
- Минусы: не подходит для карт РФ/СБП, данные и компания за рубежом.

### Модель данных (для A/B, `auth_db` или `payment_db`)

- `payments`: `id` (uuid), `orderId` (FK/индекс), `userId`, `provider`,
  `providerPaymentId` (unique nullable), `idempotencyKey` (unique),
  `amountMinor` (целое, копейки; не float), `currency` (`RUB`), `status`
  `pending|waiting_for_capture|succeeded|canceled|failed|refunded|partially_refunded`,
  `confirmationUrl`, `paymentMethod`, `paidAt`, `rawPayload jsonb`, timestamps.
- `payment_events`: `id`, `provider`, `providerEventId` (unique), `type`,
  `payload jsonb`, `processedAt`, `status` — идемпотентность webhook.
- `refunds`: `id`, `paymentId`, `providerRefundId`, `amountMinor`, `status`,
  `reason`, `idempotencyKey`, timestamps.
- `payments` — только одна активная попытка оплаты заказа (partial unique index
  `WHERE status IN (...)`), либо явное правило переиспользования pending-платежа.
- Статусная машина: `pending → waiting_for_capture → succeeded`, `pending →
canceled/failed`, `succeeded → refunded/partially_refunded`; переходы только
  через сервис с проверкой текущего статуса (`UPDATE ... WHERE status IN (...)`).

### API и поток

- `POST /api/v1/orders/:id/payments` (JWT, владелец/менеджер):
  `Idempotency-Key` header (или ключ в теле) → создаёт/возвращает существующий
  pending-платёж → `{ data: { paymentId, status, confirmationUrl } }`.
- `GET /api/v1/orders/:id/payments` (владелец/менеджер/админ) — история.
- `GET /api/v1/payments/:id` (владелец/админ) — статус.
- `POST /api/v1/payments/:id/refund` (admin/manager, `Idempotency-Key`) `{ amount?,
reason }` — полный/частичный возврат; при полном возврате заказ можно перевести
  в `cancelled`/`refunded` (согласовать правило; текущий enum заказов знает только
  `cancelled`).
- `POST /api/v1/payments/webhooks/:provider` (public, raw body): проверка подписи/
  IP → быстрый `200` → идемпотентная обработка (в транзакции: событие + платёж +
  заказ `paid` при `succeeded`, outbox `order.paid.v1`/`payment.succeeded.v1` →
  email/уведомление/webhooks).
- `POST /api/v1/payments/:id/cancel` — отмена pending-платежа.
- При отмене заказа с оплаченным платежом — либо запрет (`409`), либо
  автоматический возврат по явному флагу; правило зафиксировать до реализации.

### Безопасность и надёжность

- Webhook: raw body сохраняется до парсинга (в Nest `rawBody: true`; gateway уже
  пробрасывает raw body), проверка подписи/таймстампа, защита от replay по
  `providerEventId`, rate limit, всегда сверять `amount`/`currency`/`orderId` с БД.
- Секреты провайдера только в `.env`; в логах нет PAN/CVC/токенов; аудит
  `payment.created|succeeded|failed|refunded`.
- Идемпотентность: unique `idempotencyKey`, unique `providerEventId`, повторный
  webhook не меняет состояние; при ошибке обработки — BullMQ retry + DLQ, ручной
  replay.
- Сверка (reconciliation): cron/ручной запуск сверяет pending-платежи старше N
  минут с API провайдера; метрики `payments_created_total`, `payments_failed_total`,
  `payment_webhook_errors_total`.
- Frontend: на странице заказа — кнопка «Оплатить», статус платежа, возврат;
  страница возврата с `returnUrl` опрашивает статус (TanStack Query) до
  `succeeded/failed`; ошибки через `getErrorMessage`.

### Тесты

- Unit: state machine, маппинг статусов провайдера, подпись/проверка webhook,
  идемпотентность, расчёт суммы в minor units.
- E2E с mock-провайдером: создание платежа → redirect URL, webhook succeeded →
  заказ `paid` и событие outbox, повторный webhook → без изменений, неверная
  подпись → 401/400, несовпадение суммы → отказ + аудит, refund → статус,
  отмена/повторная оплата.

---

## 9. Фича 7. PDF / Excel / отчёты

### Цель и рамки

- Отчёты по заказам, товарам/остаткам, оплатам/возвратам, пользователям/аудиту,
  сотрудникам/задачам; выгрузка в PDF, Excel (XLSX), при необходимости CSV.
- Асинхронная генерация для больших выборок, история заданий, скачивание по
  краткоживущей ссылке, email-доставка отчёта, расписание (daily/weekly) — после
  MVP.
- Красивый PDF с кириллицей (шрифты Noto Sans/DejaVu), шапка/футер, номера
  страниц, таблицы; Excel с заголовками, автофильтром, закреплением строк,
  форматами чисел/дат, несколькими листами.

### Варианты технологий

**A. Новый `report-service` + `pdfmake` + `exceljs` + BullMQ + S3 (Recommended)**

- `backend/apps/report-service` (`:3006`), БД `report_db` (TypeORM), Swagger,
  health, собственный BullMQ worker (Redis уже есть).
- Данные: внутренние endpoint'ы сервисов-владельцев (`auth-service` — заказы/
  товары/оплаты/аудит, `employee-service`/`task-service` — CRM) с
  `x-internal-token`, пагинация/стриминг, без прямого доступа в чужие БД.
- PDF: `pdfmake` (декларативные документы, таблицы, шапки/футеры, шрифты с
  кириллицей; чистый JS, без Chromium).
- Excel: `exceljs` (streaming writer для больших файлов, стили, формулы,
  автофильтр, несколько листов).
- Очередь `reports`: `jobId` = `report:<jobId>`, прогресс/статус в БД, ретраи
  только для transient-ошибок, таймаут, ограничение параллельности worker'ов.
- Артефакты в S3: `reports/<userId>/<jobId>.<ext>`, presigned URL (5–15 мин),
  lifecycle-очистка (7–30 дней), server-side encryption если доступно.
- Плюсы: чистая граница, не грузит API-сервисы, масштабируется отдельно,
  переиспользует S3/Redis/BullMQ.
- Минусы: +1 сервис, нужны внутренние endpoint'ы данных в доменах.

**B. Модуль `reports` в `auth-service` + те же `pdfmake`/`exceljs`**

- Без нового сервиса; коммерческие отчёты из `auth_db`, CRM — через внутренние
  HTTP-вызовы `employee-service`/`task-service`.
- Плюсы: быстрее старт, меньше инфраструктуры.
- Минусы: `auth-service` становится тяжелее, генерация PDF/XLSX делит процесс с
  API (нужен аккуратный worker/лимиты).

**C. HTML → PDF через Playwright/Puppeteer + `exceljs`**

- Рендер HTML/CSS в PDF в headless Chromium (богатая вёрстка, печатные стили),
  Excel — `exceljs`.
- Плюсы: максимум свободы дизайна, знакомый HTML/CSS.
- Минусы: тяжёлый образ/память, долгий старт, сложнее деплой и безопасность;
  worker обязательно отдельный.

**D. BI-платформа (Metabase/Superset) + экспорт**

- Дашборды/отчёты в BI, встроенные через iframe/SSO, Excel-выгрузки из BI или
  приложения.
- Плюсы: аналитика и конструктор отчётов без кода, быстро для бизнеса.
- Минусы: +контейнер/БД, права/SSO, ограниченный контроль PDF-брендинга,
  отдельный контур данных.

### Модель данных и API (для A/B/C)

- `report_jobs`: `id` (uuid), `userId`, `type` (`orders|products|payments|audit|
employees|tasks`), `format` (`pdf|xlsx|csv`), `params jsonb` (валидированные
  фильтры/даты), `status` (`queued|processing|completed|failed|canceled`),
  `progress` (0–100), `fileKey`, `fileName`, `mimeType`, `sizeBytes`, `error`,
  `attempts`, timestamps; индексы `(userId, createdAt)`.
- `report_schedules` (опционально): `id`, `userId`, `type`, `format`, `cron`,
  `params`, `recipients`, `enabled`, `nextRunAt`, `lastRunAt`.
- API (gateway → `report-service` или `auth-service`):
  - `POST /api/v1/reports/jobs` `{ type, format, params }` → `202 { data: job }`;
  - `GET /api/v1/reports/jobs` → `{ data, meta }` (свои; admin — все);
  - `GET /api/v1/reports/jobs/:id` → `{ data: job }`;
  - `GET /api/v1/reports/jobs/:id/download` → стрим файла или `302` на presigned
    S3 URL (проверка владельца/роли, `Content-Disposition`);
  - `DELETE /api/v1/reports/jobs/:id` — отмена/удаление;
  - `GET/POST/PATCH/DELETE /api/v1/reports/schedules` (если включено расписание).
- Внутренние endpoint'ы источников: например
  `GET /internal/reports/orders?dateFrom=&dateTo=&cursor=` и т.д. с
  `x-internal-token`, только необходимые поля, потоково/страницами.

### Безопасность, производительность, тесты

- RBAC и ownership: пользователь видит только свои отчёты/данные; отчёты по
  сотрудникам/аудиту — admin/manager; проверка прав на тип отчёта и фильтры
  (нельзя запросить чужие заказы через параметр).
- CSV/Excel formula injection: значения, начинающиеся с `=`, `+`, `-`, `@`,
  экранируются/префиксуются; HTML в PDF-шаблонах экранируется.
- Лимиты: максимальное число строк на PDF/XLSX, таймаут генерации, лимит
  размера файла, rate limit на создание job'ов; S3-ключи генерирует сервер.
- CPU-тяжёлая генерация — только в worker'е (не в HTTP-процессе), при больших
  объёмах — `worker_threads` или отдельный пул; стриминг XLSX.
- Аудит экспорта (кто, что, фильтры, формат) и метрики длительности/ошибок.
- Тесты: unit — формирование колонок/итогов, экранирование формул, фильтры,
  state machine job'а; e2e — создать job → worker (mock/in-process) → файл в
  mock S3 → download; PDF начинается с `%PDF-` и содержит текст (через парсер),
  XLSX открывается `exceljs` и содержит ожидаемые строки; чужие job'ы → 403/404;
  истёкший/невалидный job → 409/410.

---

## 10. Фича 8. Webhooks

### Цель и рамки

Два направления, оба нужны:

- **Исходящие webhooks** для интеграций: админ управляет endpoint'ами (URL,
  события, секрет, активно), при событиях домена (сотрудники, задачи, заказы,
  оплаты, уведомления) отправляет подписанный HTTP POST с ретраями, журналом
  доставок, ручным повтором и ротацией секрета.
- **Входящие webhooks** от внешних систем: платежи (YooKassa/Т-Банк/Stripe),
  статусы SMS/email, возможные интеграции. Проверка подписи по raw body,
  идемпотентность, быстрый `2xx`, асинхронная обработка.

### Варианты технологий

**A. Свои webhooks в `notification-service` на `@nestjs/webhooks`/HMAC + BullMQ + БД (Recommended)**

- Исходящие: `webhook_endpoints` (`id`, `url`, `description`, `events[]`, `secret`
  в зашифрованном виде/через KMS, `previousSecret?`, `previousSecretExpiresAt?`,
  `isActive`, `createdBy`, timestamps), `webhook_deliveries` (`id`, `endpointId`,
  `eventId`, `eventType`, `payload jsonb`, `status`
  `pending|success|failed`, `attempts`, `lastStatusCode`, `lastError`,
  `lastResponseSnippet` (обрезанный, без секретов), `nextAttemptAt`,
  `deliveredAt`, timestamps), `webhook_delivery_attempts` (опционально).
- Потребление событий: Kafka consumer (расширить существующий) + outbox-события
  новых доменов; fan-out по подписанным endpoint'ам; отдельная очередь BullMQ
  `webhooks` с `jobId = webhook:<endpointId>:<eventId>` (идемпотентность).
- Подпись: `X-Webhook-Id`, `X-Webhook-Event`, `X-Webhook-Timestamp`,
  `X-Webhook-Signature: sha256=<hex>` = HMAC-SHA256(secret, `${timestamp}.${rawBody}`);
  сравнение constant-time; окно timestamp ±5 минут; ротация секрета — два
  активных секрета на период перекрытия.
- Payload: `{ id, type, version, createdAt, data }`; типы версионируются
  (`order.paid.v1` и т.п.), ретраи не меняют `id`/payload.
- Ретраи: экспоненциальный backoff (например 30с, 2м, 10м, 1ч, 6ч; 5–8 попыток),
  затем `failed` + DLQ/запись; ручной replay из админки (новая попытка с тем же
  `eventId`, отдельная запись/попытка). Таймауты connect/response 5/10 сек,
  максимум размера ответа.
- SSRF-защита: только `https` в production (http допустим в dev/localhost по
  флагу), запрет userinfo в URL, резолв DNS и блокировка loopback/private/
  link-local/CGNAT/metadata (`169.254.169.254`, `::1`, `fc00::/7` и т.п.),
  защита от DNS rebinding (подключение к проверенному IP с сохранением Host/SNI),
  `maxRedirects: 0`, опциональный allowlist доменов.
- Входящие: `POST /api/v1/webhooks/:provider` (публичный) или доменные пути
  (`/api/v1/payments/webhooks/:provider`, `/api/v1/email/webhooks/:provider`,
  `/api/v1/sms/webhooks/:provider`); raw body (`rawBody: true`), проверка подписи/
  IP/таймстампа, идемпотентность по `providerEventId`, ответ `200/204` сразу,
  обработка через BullMQ/outbox, ошибка обработки → ретрай/DLQ.
- Плюсы: полный контроль, единый журнал/аудит, нет внешних расходов,
  переиспользует Kafka/BullMQ/Redis/Postgres.
- Минусы: больше кода (SSRF, подписи, ретраи, UI), нужно тестировать безопасность.

**B. Managed-доставка (Svix / Hookdeck / Convoy)**

- Исходящие webhooks через провайдера: он хранит подписи, ретраи, DLQ, portal
  для клиентов; приложение отправляет события в его API.
- Входящие всё равно проверяем сами (raw body/подпись).
- Плюсы: надёжность и меньше кода, готовый портал/аналитика.
- Минусы: платно, данные событий у третьей стороны, зависимость от сети/лимитов,
  интеграция прав/событий всё равно нужна.

**C. MVP без админки и журнала**

- Только исходящая отправка событий с HMAC и BullMQ retries/DLQ + входящие
  webhooks с проверкой подписи; настройка endpoint'ов через env/конфиг.
- Плюсы: быстро; минусы: нет самообслуживания, истории, replay и ротации.

### API (для A)

- `GET/POST/PATCH/DELETE /api/v1/webhooks/endpoints` (admin; список/CRUD, секрет
  показывается один раз при создании/ротации).
- `POST /api/v1/webhooks/endpoints/:id/test` — тестовая доставка.
- `POST /api/v1/webhooks/endpoints/:id/rotate-secret` — новый секрет + старый
  действует N часов.
- `GET /api/v1/webhooks/deliveries` (admin, фильтры endpoint/status/eventType/даты),
  `GET /api/v1/webhooks/deliveries/:id`, `POST /api/v1/webhooks/deliveries/:id/retry`.
- `GET /api/v1/webhooks/events` — каталог типов событий/версий.
- Входящие — по путям провайдеров, без JWT, с rate limit и проверкой подписи.

### Frontend и тесты

- Страница `Webhooks`: список endpoint'ов, форма создания/редактирования,
  чекбоксы событий, тест, ротация секрета, журнал доставок с фильтрами, просмотр
  ответа, кнопка Retry.
- Unit: HMAC-подпись/проверка, constant-time, окно timestamp, SSRF-валидатор
  (IPv4/IPv6, DNS rebinding, редиректы), backoff-расчёт, идемпотентность jobId,
  ротация секрета.
- E2E: событие Kafka → доставка на mock-receiver (проверка заголовков/подписи/
  payload), 500/таймаут → ретраи → failed/DLQ, ручной retry, отключённый
  endpoint не получает события, входящий webhook: неверная подпись → 401,
  повторный eventId не обрабатывается дважды, SSRF-адрес отклоняется.

---

## 11. Сквозные изменения и порядок реализации

### Инфраструктура и конфиг

- `docker/postgres/init/01-create-databases.sql`: `notification_db`
  (+ `report_db` при выборе нового `report-service`); Compose `x-app-env`,
  health-check'и сервисов с БД.
- `docker/kafka/create-topics.sh` и `listAllEventTopics()`: новые базовые
  события и retry/DLQ.
- `api-gateway/proxy/proxy.service.ts`: новые префиксы; для Socket.IO —
  маршрутизация по namespace/пути к `notification-service` (или SSE-вариант).
- `configuration.ts`, `env.validation.ts`, `.env.example`, `backend/README.md`,
  `backend/SKILL.md`, `frontend/SKILL.md`, `backend/docker-compose.yml`.
- `libs/common`: переиспользуемые вещи без бизнес-логики (например, HMAC/SSRF
  helpers, если понадобятся shared-утилиты; иначе держать в доменных модулях).

### Предлагаемые фазы после выбора технологий

1. **Фундамент:** `notification_db`, TypeORM/health в `notification-service`,
   Mailpit, базовые адаптеры (mock email/sms/payment), skills по выбранным фичам.
2. **Коммуникации:** уведомления (хранение/REST/real-time), OTP, email, SMS.
3. **Интеграции и деньги:** OAuth (Google/Yandex), платежи, webhooks
   (входящие для платежей/SMS/email + исходящие).
4. **Отчётность:** report-service/модуль, PDF/XLSX, S3, frontend-страницы.
5. **Стабилизация:** e2e, нагрузочные/лимитные проверки, документация,
   observability-метрики/алерты, финальные `lint`/`test`/`build`/`test:e2e`.

### Skills

Использованы установленные skills из `backend/.agents/skills/`:
`nestjs`, `nestjs-feature`, `nestjs-auth`, `nestjs-data`, `nestjs-production`,
`nestjs-testing`.

После выбора стека создаются проектные skills (по одной на фичу) в
`backend/.agents/skills/`:

| Фича        | Skill                           | Что зафиксирует                                                             |
| ----------- | ------------------------------- | --------------------------------------------------------------------------- |
| Email       | `email-delivery/SKILL.md`       | выбранный транспорт, шаблоны, очередь, suppression, unsubscribe, env, тесты |
| Уведомления | `notifications-center/SKILL.md` | модель, REST/socket-контракт, gateway/socket proxy, preferences, тесты      |
| OTP         | `otp/SKILL.md`                  | Redis-ключи/TTL/лимиты, доставка, TOTP/challenge flow, тесты                |
| SMS         | `sms-delivery/SKILL.md`         | `SmsProvider`, выбранный провайдер, rate limit, opt-out, статусы            |
| OAuth       | `oauth-oidc/SKILL.md`           | `openid-client`/Passport, state/PKCE/nonce, linking, env, тесты             |
| Платежи     | `payments/SKILL.md`             | провайдер, state machine, webhook, refund, идемпотентность, тесты           |
| Отчёты      | `reports-export/SKILL.md`       | генератор PDF/XLSX, очередь, S3, RBAC, тесты                                |
| Webhooks    | `webhooks/SKILL.md`             | подпись/ротация, SSRF, ретраи/DLQ, журнал, входящие, тесты                  |

---

## 12. Зафиксированные решения

1. Email: `@nestjs/mail` + SMTP (Mailpit локально, LogMailTransport fallback) +
   BullMQ; шаблоны с переменными и экранированием.
2. Уведомления: `notification-service` + `notification_db` + REST + **SSE** +
   BullMQ. Socket.IO для уведомлений не используется.
3. OTP: Redis + HMAC-хеш + TTL/лимиты + доставка через `notification-service`,
   плюс TOTP/2FA на `otplib` с pre-auth challenge.
4. SMS: адаптер `SmsProvider`, SMS.ru primary, mock в dev/test, BullMQ, opt-out.
5. OAuth: `openid-client` для Google OIDC + Yandex OAuth2 adapter, PKCE/state,
   one-time code exchange.
6. Платежи: модуль `payments` в `auth-service`, YooKassa adapter + mock provider
   для локальной разработки/тестов, атомарное обновление заказа.
7. Отчёты: отдельный `report-service` (`report_db`, `:3006`), `pdfmake`,
   `exceljs`, BullMQ, S3 presigned URL (локальный fallback без S3).
8. Webhooks: собственная реализация в `notification-service` с HMAC, журналом,
   SSRF-защитой, ретраями и входящими webhook-провайдеров.
9. Порядок работ: фазами с проверками после каждой фазы (фундамент →
   коммуникации → интеграции/платежи → отчёты → стабилизация).
