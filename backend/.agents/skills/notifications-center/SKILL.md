# Notifications center (SSE + BullMQ)

Use when changing in-app notifications in `notification-service`.

- Storage: `notification_db`, entities `Notification`, `NotificationPreference`,
  `NotificationDelivery`; dedupe key unique per user/event.
- REST (`/api/v1/notifications`): list `{ data, meta }`, unread-count,
  `PATCH /:id/read`, `POST /read-all`, `DELETE /:id`, `GET/PATCH /preferences`.
- Real-time: **SSE** only (`GET /api/v1/notifications/stream`,
  `text/event-stream`) with `notification` events and 15s heartbeat. No Socket.IO
  for notifications. The gateway streams responses and passes the trusted
  `x-user-id`; direct callers cannot spoof identity in Compose.
- BullMQ `notifications` worker consumes Kafka events idempotently, stores
  notification, emits SSE. Async channel fan-out (email/SMS/webhooks) goes
  through BullMQ with retries/DLQ; keep existing retry topics.
- Frontend uses fetch + ReadableStream with Bearer token, reconnect with backoff;
  read/delete via REST. Never put JWTs in URLs.
- Tests: dedupe, preferences, SSE event isolation by user, REST pagination/read.
